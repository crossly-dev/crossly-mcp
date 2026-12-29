/**
 * The Events extension (events.ts), poll mode: declared in `server/discover` only, three event types read from logs
 * the api already keeps, as the caller; the cursor is the whole position; no stream, no webhook subscriptions.
 */
import { describe, expect, it } from 'vitest';

import type { ToolClient, ToolRequest } from '../api.js';
import {
  decodeCursor,
  encodeCursor,
  EVENT_SOURCES,
  eventsSince,
  type LogRow,
  MAX_PAGES,
  NEXT_POLL_MS,
} from '../events.js';
import { handleHostedMcpPost } from '../hosted.js';
import { envelope, errorOf, MODERN, resultOf } from './_modern.js';

const EVENTS = 'io.modelcontextprotocol/events';
const SALE = 'crossly.sale.recorded';

const sale = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `e${n}`,
  createdAt: `2026-12-28T10:0${n}:00.000Z`,
  title: `Item ${n}`,
  orderId: `o${n}`,
  listingId: null,
  event: {
    kind: 'sale',
    occurredAt: `2026-12-28T10:0${n}:00.000Z`,
    scope: { platform: 'ebay', account: 'secret-account' },
  },
  // Fields a payload must never carry.
  reports: [{ id: 'r1' }],
  ...extra,
});

/** An api whose detected-events log is `log` (newest first) and whose ship queue is `orders`. */
function fakeApi(log: Record<string, unknown>[] = [], orders: Record<string, unknown>[] = []) {
  const calls: ToolRequest[] = [];
  const state = { log, orders, deny: false };
  const client: ToolClient = {
    raw: {
      request: async <T>(opts: ToolRequest): Promise<T> => {
        calls.push(opts);
        if (state.deny) throw Object.assign(new Error('missing scope'), { status: 403, code: 'insufficient_scope' });
        if (opts.path === '/v1/detected-events/events') {
          return { data: state.log, pagination: { nextCursor: null, hasMore: false } } as T;
        }
        if (opts.path === '/v1/orders') return { data: state.orders, pagination: { page: 1, limit: 50 } } as T;
        return {} as T;
      },
    },
  };
  return { client, calls, state };
}

const post = (
  client: ToolClient,
  method: string,
  params: Record<string, unknown> = {},
  opts: { principal?: string | null; declared?: boolean } = {},
) =>
  handleHostedMcpPost({
    client,
    principal: opts.principal === undefined ? 'alice' : opts.principal,
    body: {
      jsonrpc: '2.0',
      id: 1,
      method,
      params: { ...params, _meta: envelope(opts.declared === false ? undefined : { [EVENTS]: {} }) },
    },
    // The event name is mirrored into Mcp-Name, as a tool's name is.
    mcpHeaders: {
      'mcp-protocol-version': MODERN,
      'mcp-method': method,
      ...(typeof params.name === 'string' ? { 'mcp-name': params.name } : {}),
    },
  });

interface Poll {
  events: { eventId: string; name: string; timestamp: string; data: Record<string, unknown> }[];
  cursor: string;
  truncated?: boolean;
  hasMore?: boolean;
  nextPollMs: number;
  resultType: string;
}

describe('Events extension: declaration and events/list', () => {
  it('is declared under capabilities.extensions of server/discover, and never by initialize', async () => {
    const { client } = fakeApi();
    const { capabilities } = resultOf<{ capabilities: { extensions?: Record<string, unknown> } }>(
      await post(client, 'server/discover'),
    );
    expect(capabilities.extensions?.[EVENTS]).toEqual({});
    const init = await handleHostedMcpPost({
      client,
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'c', version: '1' } },
      },
    });
    expect(JSON.stringify(init.body)).not.toContain('events');
    for (const method of ['events/list', 'events/poll']) {
      const out = await handleHostedMcpPost({ client, body: { jsonrpc: '2.0', id: 2, method } });
      expect((out.body as { error: { code: number } }).error.code, method).toBe(-32601);
    }
  });

  it('lists three event types, poll delivery only, each with an input and a payload schema', async () => {
    const { client, calls } = fakeApi();
    const { events, resultType } = resultOf<{
      resultType: string;
      events: { name: string; description: string; delivery: string[]; inputSchema: unknown; payloadSchema: unknown }[];
    }>(await post(client, 'events/list'));
    expect(resultType).toBe('complete');
    expect(events.map((e) => e.name)).toEqual([
      'crossly.sale.recorded',
      'crossly.offer.received',
      'crossly.order.needs_shipping',
    ]);
    for (const event of events) {
      expect(event.delivery, event.name).toEqual(['poll']);
      expect(event.inputSchema, event.name).toMatchObject({ type: 'object', additionalProperties: false });
      expect(event.payloadSchema, event.name).toMatchObject({ type: 'object' });
      // Public text: what happened and which tool reads the details; never how a marketplace is reached.
      expect(event.description).not.toMatch(/cookie|extension|session|browser|scrap|log ?in|partner|official/i);
    }
    // Listing the types reads no account.
    expect(calls).toEqual([]);
  });
});

describe('Events extension: events/poll', () => {
  it('starts from now with a null cursor: no events, a cursor at the newest row', async () => {
    const { client, calls } = fakeApi([sale(3), sale(2), sale(1)]);
    const out = await post(client, 'events/poll', { name: SALE, cursor: null });
    const poll = resultOf<Poll>(out);
    expect(poll.events).toEqual([]);
    expect(decodeCursor(poll.cursor)).toEqual({ t: '2026-12-28T10:03:00.000Z', ids: ['e3'] });
    expect(poll.nextPollMs).toBe(NEXT_POLL_MS);
    expect(poll.resultType).toBe('complete');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      method: 'GET',
      path: '/v1/detected-events/events',
      query: { kinds: 'sale,multi_item_sale', limit: 50 },
    });
  });

  it('returns what happened since the cursor, oldest first, with ids and no account details', async () => {
    const api = fakeApi([sale(3), sale(2), sale(1)]);
    const start = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: null }));
    api.state.log = [
      sale(5, { event: { kind: 'multi_item_sale', scope: { platform: 'etsy' } } }),
      sale(4),
      ...api.state.log,
    ];
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: start.cursor }));
    expect(poll.events).toEqual([
      {
        eventId: 'e4',
        name: SALE,
        timestamp: '2026-12-28T10:04:00.000Z',
        data: {
          kind: 'sale',
          platform: 'ebay',
          title: 'Item 4',
          orderId: 'o4',
          occurredAt: '2026-12-28T10:04:00.000Z',
        },
      },
      {
        eventId: 'e5',
        name: SALE,
        timestamp: '2026-12-28T10:05:00.000Z',
        data: { kind: 'multi_item_sale', platform: 'etsy', title: 'Item 5', orderId: 'o5' },
      },
    ]);
    expect(JSON.stringify(poll)).not.toContain('secret-account');
    expect(api.calls.at(-1)!.query).toMatchObject({ since: '2026-12-28T10:03:00.000Z' });
    // The new cursor is past both: the next poll returns nothing, on a server that remembers nothing.
    const again = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: poll.cursor }));
    expect(again.events).toEqual([]);
    expect(again.cursor).toBe(poll.cursor);
  });

  it('honours maxEvents: the oldest first, hasMore, and a cursor the rest continues from', async () => {
    const api = fakeApi([sale(3), sale(2), sale(1)]);
    const cursor = encodeCursor({ t: '2026-12-28T10:01:00.000Z', ids: ['e1'] });
    const first = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor, maxEvents: 1 }));
    expect(first.events.map((e) => e.eventId)).toEqual(['e2']);
    expect(first.hasMore).toBe(true);
    const rest = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: first.cursor }));
    expect(rest.events.map((e) => e.eventId)).toEqual(['e3']);
    expect(rest.hasMore).toBe(false);
  });

  it('passes the platform argument to the log, and refuses an argument it does not know', async () => {
    const api = fakeApi([sale(1)]);
    await post(api.client, 'events/poll', { name: SALE, cursor: null, arguments: { platform: 'ebay' } });
    expect(api.calls[0]!.query).toMatchObject({ platforms: 'ebay' });
    const bad = await post(api.client, 'events/poll', { name: SALE, cursor: null, arguments: { buyer: 'x' } });
    expect(errorOf(bad).code).toBe(-32602);
  });

  it('reads the ship queue for crossly.order.needs_shipping, and delivers ids only', async () => {
    const order = (n: number) => ({
      id: `o${n}`,
      createdAt: `2026-12-28T11:0${n}:00.000Z`,
      status: 'needs_fulfillment',
      platform: 'ebay',
      orderNumber: `111-000000${n}-0000000`,
      listingId: `l${n}`,
      buyerName: 'Jane Buyer',
      buyerAddress: { line1: '1 Main St' },
    });
    const api = fakeApi([], [order(1)]);
    const name = 'crossly.order.needs_shipping';
    const start = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: null }));
    expect(api.calls[0]).toMatchObject({ path: '/v1/orders', query: { status: 'needs_fulfillment', page: 1 } });
    api.state.orders = [order(2), order(1)];
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: start.cursor }));
    expect(poll.events).toEqual([
      {
        eventId: 'o2',
        name,
        timestamp: '2026-12-28T11:02:00.000Z',
        data: { orderId: 'o2', orderNumber: '111-0000002-0000000', platform: 'ebay', listingId: 'l2' },
      },
    ]);
    expect(JSON.stringify(poll)).not.toMatch(/Jane|Main St/);
  });

  it('refuses a token without the scope with the forbidden error naming it, and an anonymous poll', async () => {
    const api = fakeApi([sale(1)]);
    const cursor = encodeCursor({ t: '2026-12-28T10:00:00.000Z', ids: [] });
    api.state.deny = true;
    const refused = await post(api.client, 'events/poll', { name: SALE, cursor });
    expect(errorOf(refused)).toMatchObject({ code: -32024, data: { requiredScope: 'activity:read' } });
    api.state.deny = false;
    api.calls.length = 0;
    const anonymous = await post(api.client, 'events/poll', { name: SALE, cursor }, { principal: null });
    expect(errorOf(anonymous).code).toBe(-32024);
    expect(api.calls).toEqual([]);
  });

  it('refuses an unknown event type (-32023) and a cursor it did not issue (-32602)', async () => {
    const { client } = fakeApi([sale(1)]);
    expect(errorOf(await post(client, 'events/poll', { name: 'crossly.nope', cursor: null })).code).toBe(-32023);
    expect(errorOf(await post(client, 'events/poll', { name: SALE, cursor: 'garbage' })).code).toBe(-32602);
  });

  it('offers no webhook subscription and no stream', async () => {
    const { client } = fakeApi();
    const subscribe = await post(client, 'events/subscribe', {
      name: SALE,
      delivery: { mode: 'webhook', url: 'https://example.com/hook', secret: `whsec_${'a'.repeat(32)}` },
    });
    expect(errorOf(subscribe).code).toBe(-32026);
    const stream = await post(client, 'events/stream', { name: SALE });
    expect(stream.status).toBe(404);
    expect(errorOf(stream).code).toBe(-32601);
  });
});

describe('eventsSince', () => {
  const row = (n: number, at = `2026-12-28T10:00:${String(n).padStart(2, '0')}.000Z`): LogRow => ({
    id: `r${n}`,
    at,
    data: { n },
  });
  /** A log of `rows` (newest first), served `size` rows per page. */
  const paged = (rows: LogRow[], size: number) => {
    const asked: (string | null)[] = [];
    return {
      asked,
      page: async (_args: object, _since: string | null, next: string | null) => {
        asked.push(next);
        const from = next ? Number(next) : 0;
        return { rows: rows.slice(from, from + size), next: from + size < rows.length ? String(from + size) : null };
      },
    };
  };
  const at = (n: number) => encodeCursor({ t: row(n).at, ids: [`r${n}`] });

  it('starts an empty log at this moment', async () => {
    const out = await eventsSince(paged([], 10), {}, null, 100, () => new Date('2026-12-28T12:00:00.000Z'));
    expect(out.events).toEqual([]);
    expect(decodeCursor(out.cursor!)).toEqual({ t: '2026-12-28T12:00:00.000Z', ids: [] });
  });

  it('walks pages back to the cursor and stops there', async () => {
    const log = paged([row(6), row(5), row(4), row(3), row(2), row(1)], 2);
    const out = await eventsSince(log, {}, at(2));
    expect(out.events.map((e) => e.eventId)).toEqual(['r3', 'r4', 'r5', 'r6']);
    expect(out.truncated).toBeUndefined();
    expect(log.asked).toEqual([null, '2', '4']);
  });

  it('says truncated when the gap is longer than it walks, and still returns the newest part', async () => {
    const rows = Array.from({ length: MAX_PAGES * 2 + 3 }, (_, i) => row(MAX_PAGES * 2 + 3 - i));
    const log = paged(rows, 2);
    const out = await eventsSince(log, {}, at(1));
    expect(log.asked).toHaveLength(MAX_PAGES);
    expect(out.truncated).toBe(true);
    expect(out.events).toHaveLength(MAX_PAGES * 2);
    expect(out.events.at(-1)!.eventId).toBe(`r${MAX_PAGES * 2 + 3}`);
  });

  it('delivers rows created in the same instant exactly once', async () => {
    const same = '2026-12-28T10:00:05.000Z';
    const log = paged([row(7, same), row(6, same), row(5, same), row(1)], 10);
    const first = await eventsSince(log, {}, at(1), 2);
    // Oldest first within the walk: the list is newest first, so the two oldest of the three come out.
    expect(first.events.map((e) => e.eventId)).toEqual(['r5', 'r6']);
    expect(first.hasMore).toBe(true);
    const second = await eventsSince(log, {}, first.cursor);
    expect(second.events.map((e) => e.eventId)).toEqual(['r7']);
    expect((await eventsSince(log, {}, second.cursor)).events).toEqual([]);
  });

  it('reads cursors it wrote and nothing else', () => {
    const mark = { t: '2026-12-28T10:00:00.000Z', ids: ['a', 'b'] };
    expect(decodeCursor(encodeCursor(mark))).toEqual(mark);
    for (const bad of [
      '',
      'garbage',
      Buffer.from('{"t":"nope","ids":[]}').toString('base64url'),
      encodeCursor({ t: mark.t } as never),
    ]) {
      expect(decodeCursor(bad), bad).toBeNull();
    }
  });

  it('names a scope for every source', () => {
    expect(EVENT_SOURCES.map((s) => [s.name, s.scope])).toEqual([
      ['crossly.sale.recorded', 'activity:read'],
      ['crossly.offer.received', 'activity:read'],
      ['crossly.order.needs_shipping', 'orders:read'],
    ]);
  });
});
