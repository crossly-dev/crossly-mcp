/**
 * The Events extension (events.ts), poll mode: declared in `server/discover` only, four event types read from lists
 * the api already keeps, as the caller, each through a route a default connection may read; the cursor is the whole
 * position; no stream, no webhook subscriptions.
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
const OFFER = 'crossly.offer.received';

/** A row of GET /v1/sales, with the fields a payload must never carry. */
const sale = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `s${n}`,
  detectedAt: `2026-12-28T10:0${n}:00.000Z`,
  platform: 'ebay',
  itemTitle: `Item ${n}`,
  orderId: `o${n}`,
  listingId: null,
  salePrice: '42.00',
  buyerUsername: 'secret-buyer',
  ...extra,
});

/** A row of GET /v1/offers/received. */
const offer = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `f${n}`,
  createdAt: `2026-12-28T12:0${n}:00.000Z`,
  receivedAt: `2026-12-28T11:5${n}:00.000Z`,
  platform: 'poshmark',
  listingId: `l${n}`,
  title: `Offered ${n}`,
  offerCents: 2500,
  status: 'open',
  ...extra,
});

/** An api serving `lists[path]` (newest first) as `{ data }` on every read of that path. */
function fakeApi(lists: Record<string, Record<string, unknown>[]> = {}) {
  const calls: ToolRequest[] = [];
  const state = { lists, deny: false };
  const client: ToolClient = {
    raw: {
      request: async <T>(opts: ToolRequest): Promise<T> => {
        calls.push(opts);
        if (state.deny) throw Object.assign(new Error('missing scope'), { status: 403, code: 'insufficient_scope' });
        return { data: state.lists[opts.path] ?? [], pagination: { page: 1, limit: 50 } } as T;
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
    // An older-revision request for an events method is an unknown method, as before.
    for (const method of ['events/list', 'events/poll', 'events/subscribe', 'events/unsubscribe']) {
      const out = await handleHostedMcpPost({ client, body: { jsonrpc: '2.0', id: 2, method } });
      expect((out.body as { error: { code: number } }).error.code, method).toBe(-32601);
    }
  });

  it('lists the event types, each with an input and a payload schema, and reads no account to do it', async () => {
    const { client, calls } = fakeApi();
    const { events, resultType } = resultOf<{
      resultType: string;
      events: { name: string; description: string; delivery: string[]; inputSchema: unknown; payloadSchema: unknown }[];
    }>(await post(client, 'events/list'));
    expect(resultType).toBe('complete');
    expect(events.map((e) => e.name)).toEqual(EVENT_SOURCES.map((s) => s.name));
    expect(events.map((e) => e.name)).toEqual([
      'crossly.sale.recorded',
      'crossly.offer.received',
      'crossly.order.needs_shipping',
      'crossly.publish.failed',
    ]);
    for (const event of events) {
      // No webhook host on this server (nothing supplied one): poll only.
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
    const { client, calls } = fakeApi({ '/v1/sales': [sale(3), sale(2), sale(1)] });
    const out = await post(client, 'events/poll', { name: SALE, cursor: null });
    const poll = resultOf<Poll>(out);
    expect(poll.events).toEqual([]);
    expect(decodeCursor(poll.cursor)).toEqual({ t: '2026-12-28T10:03:00.000Z', ids: ['s3'] });
    expect(poll.nextPollMs).toBe(NEXT_POLL_MS);
    expect(poll.resultType).toBe('complete');
    expect(calls).toHaveLength(1);
    // The sales list (sales:read), never the detected-events log (activity:read, which a default connection lacks).
    expect(calls[0]).toMatchObject({ method: 'GET', path: '/v1/sales', query: { limit: 50, page: 1 } });
    expect(calls.map((c) => c.path).join()).not.toContain('detected-events');
  });

  it('returns the sales recorded since the cursor, oldest first, with ids and no money or buyer', async () => {
    const api = fakeApi({ '/v1/sales': [sale(3), sale(2), sale(1)] });
    const start = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: null }));
    api.state.lists['/v1/sales'] = [
      sale(5, { platform: 'etsy', listingId: 'l5', itemTitle: null }),
      sale(4),
      sale(3),
      sale(2),
      sale(1),
    ];
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: start.cursor }));
    expect(poll.events).toEqual([
      {
        eventId: 's4',
        name: SALE,
        timestamp: '2026-12-28T10:04:00.000Z',
        data: { kind: 'sale', platform: 'ebay', title: 'Item 4', orderId: 'o4' },
      },
      {
        eventId: 's5',
        name: SALE,
        timestamp: '2026-12-28T10:05:00.000Z',
        data: { kind: 'sale', platform: 'etsy', orderId: 'o5', listingId: 'l5' },
      },
    ]);
    expect(JSON.stringify(poll)).not.toMatch(/secret-buyer|42\.00/);
    expect(api.calls.at(-1)!.query).toMatchObject({ since: '2026-12-28T10:03:00.000Z' });
    // The new cursor is past both: the next poll returns nothing, on a server that remembers nothing.
    const again = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: poll.cursor }));
    expect(again.events).toEqual([]);
    expect(again.cursor).toBe(poll.cursor);
  });

  it('reads the offers buyers made for crossly.offer.received (inbox:read), with ids and no amounts', async () => {
    const api = fakeApi({ '/v1/offers/received': [offer(1)] });
    const start = resultOf<Poll>(await post(api.client, 'events/poll', { name: OFFER, cursor: null }));
    expect(api.calls[0]).toMatchObject({ method: 'GET', path: '/v1/offers/received', query: { limit: 50, page: 1 } });
    expect(decodeCursor(start.cursor)).toEqual({ t: '2026-12-28T12:01:00.000Z', ids: ['f1'] });
    api.state.lists['/v1/offers/received'] = [offer(2), offer(1)];
    const poll = resultOf<Poll>(
      await post(api.client, 'events/poll', { name: OFFER, cursor: start.cursor, arguments: { platform: 'poshmark' } }),
    );
    expect(api.calls.at(-1)!.query).toMatchObject({ createdSince: '2026-12-28T12:01:00.000Z', platform: 'poshmark' });
    expect(poll.events).toEqual([
      {
        eventId: 'f2',
        name: OFFER,
        // The time Crossly recorded it (the order of the list); when the buyer made it is in the payload.
        timestamp: '2026-12-28T12:02:00.000Z',
        data: {
          kind: 'offer_received',
          platform: 'poshmark',
          title: 'Offered 2',
          listingId: 'l2',
          occurredAt: '2026-12-28T11:52:00.000Z',
        },
      },
    ]);
  });

  it('honours maxEvents: the oldest first, hasMore, and a cursor the rest continues from', async () => {
    const api = fakeApi({ '/v1/sales': [sale(3), sale(2), sale(1)] });
    const cursor = encodeCursor({ t: '2026-12-28T10:01:00.000Z', ids: ['s1'] });
    const first = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor, maxEvents: 1 }));
    expect(first.events.map((e) => e.eventId)).toEqual(['s2']);
    expect(first.hasMore).toBe(true);
    const rest = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: first.cursor }));
    expect(rest.events.map((e) => e.eventId)).toEqual(['s3']);
    expect(rest.hasMore).toBe(false);
  });

  it('passes the platform argument to the list, and refuses an argument it does not know', async () => {
    const api = fakeApi({ '/v1/sales': [sale(1)] });
    await post(api.client, 'events/poll', { name: SALE, cursor: null, arguments: { platform: 'ebay' } });
    expect(api.calls[0]!.query).toMatchObject({ platform: 'ebay' });
    const bad = await post(api.client, 'events/poll', { name: SALE, cursor: null, arguments: { buyer: 'x' } });
    expect(errorOf(bad).code).toBe(-32602);
  });

  it('reads the ship queue by entry time for crossly.order.needs_shipping, and delivers ids only', async () => {
    const order = (n: number, over: Record<string, unknown> = {}) => ({
      id: `o${n}`,
      // The marketplace's own order date: old, and not what the queue is ordered by.
      createdAt: '2026-12-01T00:00:00.000Z',
      needsFulfillmentAt: `2026-12-28T11:0${n}:00.000Z`,
      status: 'needs_fulfillment',
      platform: 'ebay',
      orderNumber: `111-000000${n}-0000000`,
      listingId: `l${n}`,
      itemTitle: `Sold ${n}`,
      buyerName: 'Jane Buyer',
      buyerAddress: { line1: '1 Main St' },
      ...over,
    });
    const api = fakeApi({ '/v1/orders': [order(1)] });
    const name = 'crossly.order.needs_shipping';
    const start = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: null }));
    expect(api.calls[0]).toMatchObject({
      path: '/v1/orders',
      query: { status: 'needs_fulfillment', sort: 'needsFulfillmentAt', page: 1 },
    });
    expect(decodeCursor(start.cursor)).toEqual({ t: '2026-12-28T11:01:00.000Z', ids: ['o1'] });
    api.state.lists['/v1/orders'] = [order(2), order(1)];
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: start.cursor }));
    expect(api.calls.at(-1)!.query).toMatchObject({ needsFulfillmentSince: '2026-12-28T11:01:00.000Z' });
    expect(poll.events).toEqual([
      {
        eventId: `o2:${Date.parse('2026-12-28T11:02:00.000Z')}`,
        name,
        timestamp: '2026-12-28T11:02:00.000Z',
        data: {
          orderId: 'o2',
          orderNumber: '111-0000002-0000000',
          platform: 'ebay',
          listingId: 'l2',
          title: 'Sold 2',
        },
      },
    ]);
    expect(JSON.stringify(poll)).not.toMatch(/Jane|Main St/);
  });

  it('fires again when an order MOVES back into the ship queue, under a new event id', async () => {
    const name = 'crossly.order.needs_shipping';
    const entered = (id: string, at: string) => ({ id, needsFulfillmentAt: at, platform: 'ebay' });
    // o1 was created in the queue and delivered; its label is then voided, which moves it back in at 11:30.
    const api = fakeApi({ '/v1/orders': [entered('o1', '2026-12-28T11:01:00.000Z')] });
    const start = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: null }));
    api.state.lists['/v1/orders'] = [entered('o1', '2026-12-28T11:30:00.000Z')];
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: start.cursor }));
    expect(poll.events.map((e) => [e.eventId, e.timestamp])).toEqual([
      [`o1:${Date.parse('2026-12-28T11:30:00.000Z')}`, '2026-12-28T11:30:00.000Z'],
    ]);
    // Once: the cursor is past that entry.
    expect(resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: poll.cursor })).events).toEqual([]);
  });

  it('never delivers an order with no entry time (it was in the queue before the time was recorded)', async () => {
    const name = 'crossly.order.needs_shipping';
    const api = fakeApi({
      '/v1/orders': [
        { id: 'o9', needsFulfillmentAt: '2026-12-28T11:09:00.000Z', platform: 'ebay' },
        { id: 'old1', needsFulfillmentAt: null, createdAt: '2026-12-28T11:59:00.000Z', platform: 'ebay' },
        { id: 'old2', createdAt: '2026-12-28T11:58:00.000Z', platform: 'ebay' },
      ],
    });
    const cursor = encodeCursor({ t: '2026-12-28T11:00:00.000Z', ids: [] });
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor }));
    expect(poll.events.map((e) => e.data.orderId)).toEqual(['o9']);
    expect(poll.truncated ?? false).toBe(false);
    // An account whose whole queue predates the time starts from this moment, not from an old order.
    api.state.lists['/v1/orders'] = [{ id: 'old1', needsFulfillmentAt: null, platform: 'ebay' }];
    const fresh = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: null }));
    expect(decodeCursor(fresh.cursor)!.ids).toEqual([]);
  });

  it('reads failed publish tasks by failure time for crossly.publish.failed, with a reason code and no error text', async () => {
    const name = 'crossly.publish.failed';
    const task = (n: number, over: Record<string, unknown> = {}) => ({
      id: `t${n}`,
      failedAt: `2026-12-28T13:0${n}:00.000Z`,
      state: 'failed',
      verb: 'crosspost',
      platform: 'mercari',
      listingId: `l${n}`,
      title: `Listing ${n}`,
      sent: { title: 'Sent title', price: '45.00' },
      failure: {
        headline: 'Mercari did not accept the listing details',
        message: 'RAW upstream: {"code":"E_422","trace":"abc123"}',
        reason: 'invalid_details',
      },
      ...over,
    });
    const api = fakeApi({ '/v1/listings/publish-tasks': [task(1)] });
    const start = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: null }));
    expect(api.calls[0]).toMatchObject({
      path: '/v1/listings/publish-tasks',
      query: { state: 'failed', order: 'failedAt', limit: 50 },
    });
    api.state.lists['/v1/listings/publish-tasks'] = [
      // A reason that is not a code (some text got there): never passed on.
      task(3, { verb: 'delist', failure: { message: 'boom', reason: 'Upstream said: token=abc' } }),
      task(2),
      task(1),
    ];
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name, cursor: start.cursor }));
    expect(api.calls.at(-1)!.query).toMatchObject({ failedSince: '2026-12-28T13:01:00.000Z' });
    expect(poll.events).toEqual([
      {
        eventId: 't2',
        name,
        timestamp: '2026-12-28T13:02:00.000Z',
        data: {
          taskId: 't2',
          listingId: 'l2',
          title: 'Listing 2',
          platform: 'mercari',
          action: 'crosspost',
          reason: 'invalid_details',
        },
      },
      {
        eventId: 't3',
        name,
        timestamp: '2026-12-28T13:03:00.000Z',
        data: {
          taskId: 't3',
          listingId: 'l3',
          title: 'Listing 3',
          platform: 'mercari',
          action: 'delist',
          reason: 'unknown',
        },
      },
    ]);
    expect(JSON.stringify(poll)).not.toMatch(/RAW upstream|E_422|token=abc|Sent title|45\.00/);
    api.state.deny = true;
    const refused = await post(api.client, 'events/poll', { name, cursor: start.cursor });
    expect(errorOf(refused)).toMatchObject({ code: -32024, data: { requiredScope: 'listings:read' } });
  });

  it('refuses a token without the scope with the forbidden error naming it, and an anonymous poll', async () => {
    const api = fakeApi({ '/v1/sales': [sale(1)] });
    const cursor = encodeCursor({ t: '2026-12-28T10:00:00.000Z', ids: [] });
    api.state.deny = true;
    const refused = await post(api.client, 'events/poll', { name: SALE, cursor });
    expect(errorOf(refused)).toMatchObject({ code: -32024, data: { requiredScope: 'sales:read' } });
    const refusedOffer = await post(api.client, 'events/poll', { name: OFFER, cursor });
    expect(errorOf(refusedOffer)).toMatchObject({ code: -32024, data: { requiredScope: 'inbox:read' } });
    api.state.deny = false;
    api.calls.length = 0;
    const anonymous = await post(api.client, 'events/poll', { name: SALE, cursor }, { principal: null });
    expect(errorOf(anonymous).code).toBe(-32024);
    expect(api.calls).toEqual([]);
  });

  it('refuses an unknown event type (-32023) and a cursor it did not issue (-32602)', async () => {
    const { client } = fakeApi({ '/v1/sales': [sale(1)] });
    expect(errorOf(await post(client, 'events/poll', { name: 'crossly.nope', cursor: null })).code).toBe(-32023);
    expect(errorOf(await post(client, 'events/poll', { name: SALE, cursor: 'garbage' })).code).toBe(-32602);
  });

  it('continues from a cursor issued before the lists changed: the position is a time, whatever list wrote it', async () => {
    // A cursor from the older log names ids this list never has; the time still bounds the walk.
    const api = fakeApi({ '/v1/sales': [sale(4), sale(3), sale(2)] });
    const old = encodeCursor({ t: '2026-12-28T10:03:00.000Z', ids: ['detected-event-id'] });
    const poll = resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: old }));
    // s3 was recorded in the cursor's own instant under an id the cursor does not hold: delivered once, here.
    expect(poll.events.map((e) => e.eventId)).toEqual(['s3', 's4']);
    expect(resultOf<Poll>(await post(api.client, 'events/poll', { name: SALE, cursor: poll.cursor })).events).toEqual([]);
  });

  it('offers no webhook subscription without a webhook host, and no stream', async () => {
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

  it('delivers a row once when a page shift brings it back', async () => {
    // A row recorded between two page reads pushes the list down: r3 ends page 1 and starts page 2.
    const pages = [
      [row(5), row(4), row(3)],
      [row(3), row(2), row(1)],
    ];
    let read = 0;
    const out = await eventsSince(
      { page: async () => ({ rows: pages[read]!, next: ++read < pages.length ? String(read) : null }) },
      {},
      at(1),
    );
    expect(out.events.map((e) => e.eventId)).toEqual(['r2', 'r3', 'r4', 'r5']);
  });

  it('names for every source a scope a default connection holds, and never activity:read', () => {
    expect(EVENT_SOURCES.map((s) => [s.name, s.scope])).toEqual([
      ['crossly.sale.recorded', 'sales:read'],
      ['crossly.offer.received', 'inbox:read'],
      ['crossly.order.needs_shipping', 'orders:read'],
      ['crossly.publish.failed', 'listings:read'],
    ]);
    // What a default MCP connection is granted (api-kit lib/atlas-oauth/mcp-scopes.ts MCP_DEFAULT_SCOPES).
    const held = ['inventory:read', 'listings:read', 'orders:read', 'inbox:read', 'messages:read', 'sales:read'];
    for (const source of EVENT_SOURCES) expect(held, source.name).toContain(source.scope);
  });
});
