/**
 * Webhook delivery of events (events-webhooks.ts): `events/subscribe` / `events/unsubscribe` on revision 2026-07-28,
 * answered when a host supplies the store and the sender. Authorized by the same read a poll makes; the id is
 * derived, never taken; older revisions and a server without a host are as they were.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { ToolClient, ToolRequest } from '../api.js';
import { decodeCursor, encodeCursor } from '../events.js';
import {
  canonicalJson,
  type EventWebhooksHost,
  isStandardWebhookSecret,
  setEventWebhooksHost,
  subscriptionIdOf,
  type WebhookSubscribeRequest,
} from '../events-webhooks.js';
import { handleHostedMcpPost } from '../hosted.js';
import { envelope, errorOf, MODERN, resultOf } from './_modern.js';

const EVENTS = 'io.modelcontextprotocol/events';
const SALE = 'crossly.sale.recorded';
const SECRET = `whsec_${Buffer.alloc(32, 7).toString('base64')}`;
const URL_A = 'https://hooks.example.com/mcp/a';

function fakeApi() {
  const calls: ToolRequest[] = [];
  const state = { deny: false };
  const client: ToolClient = {
    raw: {
      request: async <T>(opts: ToolRequest): Promise<T> => {
        calls.push(opts);
        if (state.deny) throw Object.assign(new Error('missing scope'), { status: 403, code: 'insufficient_scope' });
        return { data: [{ id: 's1', detectedAt: '2026-12-28T10:01:00.000Z', platform: 'ebay' }] } as T;
      },
    },
  };
  return { client, calls, state };
}

/** A host that stores in memory, keyed as the real one: by the derived id. */
function fakeHost() {
  const subs = new Map<string, WebhookSubscribeRequest>();
  const seen: WebhookSubscribeRequest[] = [];
  const host: EventWebhooksHost = {
    subscribe: async (request) => {
      seen.push(request);
      const id = subscriptionIdOf(`owner-of-${request.principal}`, request.url, request.name, request.arguments);
      const refreshed = subs.has(id);
      subs.set(id, request);
      return {
        id,
        refreshBefore: '2026-12-28T13:00:00.000Z',
        cursor: request.cursor,
        ...(refreshed ? { deliveryStatus: { active: true, lastDeliveryAt: null, lastError: null } } : {}),
      };
    },
    unsubscribe: async (request) =>
      subs.delete(subscriptionIdOf(`owner-of-${request.principal}`, request.url, request.name, request.arguments)),
  };
  return { host, subs, seen };
}

const post = (
  client: ToolClient,
  method: string,
  params: Record<string, unknown> = {},
  principal: string | null = 'alice',
) =>
  handleHostedMcpPost({
    client,
    principal,
    body: { jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: envelope({ [EVENTS]: {} }) } },
    mcpHeaders: {
      'mcp-protocol-version': MODERN,
      'mcp-method': method,
      ...(typeof params.name === 'string' ? { 'mcp-name': params.name } : {}),
    },
  });

const subscribeParams = (over: Record<string, unknown> = {}) => ({
  name: SALE,
  delivery: { mode: 'webhook', url: URL_A, secret: SECRET },
  ...over,
});

let h: ReturnType<typeof fakeHost>;
beforeEach(() => {
  h = fakeHost();
  setEventWebhooksHost(h.host);
});
afterEach(() => setEventWebhooksHost(null));

describe('events/list with a webhook host', () => {
  it('says poll and webhook for every event type, and still no stream', async () => {
    const { client } = fakeApi();
    const { events } = resultOf<{ events: { name: string; delivery: string[] }[] }>(await post(client, 'events/list'));
    expect(events.length).toBeGreaterThanOrEqual(4);
    for (const event of events) expect(event.delivery, event.name).toEqual(['poll', 'webhook']);
    const stream = await post(client, 'events/stream', { name: SALE });
    expect(stream.status).toBe(404);
  });

  it('declares the extension in server/discover exactly as before (the modes are in events/list)', async () => {
    const { client } = fakeApi();
    const { capabilities } = resultOf<{ capabilities: { extensions?: Record<string, unknown> } }>(
      await post(client, 'server/discover'),
    );
    expect(capabilities.extensions?.[EVENTS]).toEqual({});
  });
});

describe('events/subscribe', () => {
  it('reads the event’s own list as the caller first, then stores: id, refreshBefore, a cursor at now', async () => {
    const api = fakeApi();
    const out = resultOf<{ resultType: string; id: string; refreshBefore: string; cursor: string; truncated: boolean }>(
      await post(api.client, 'events/subscribe', subscribeParams({ arguments: { platform: 'ebay' }, ttlMs: 600_000 })),
    );
    // The same read a poll makes (sales:read on the route itself), before anything is stored.
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]).toMatchObject({ method: 'GET', path: '/v1/sales', query: { platform: 'ebay' } });
    expect(out.resultType).toBe('complete');
    expect(out.id).toMatch(/^sub_[A-Za-z0-9_-]{22}$/);
    expect(out.refreshBefore).toBe('2026-12-28T13:00:00.000Z');
    expect(out.truncated).toBe(false);
    expect(decodeCursor(out.cursor)).toEqual({ t: '2026-12-28T10:01:00.000Z', ids: ['s1'] });
    expect(h.seen[0]).toEqual({
      principal: 'alice',
      name: SALE,
      scope: 'sales:read',
      arguments: { platform: 'ebay' },
      url: URL_A,
      secret: SECRET,
      ttlMs: 600_000,
      cursor: out.cursor,
    });
  });

  it('is refused by the scope a poll needs, naming it, and nothing is stored', async () => {
    const api = fakeApi();
    api.state.deny = true;
    const refused = await post(api.client, 'events/subscribe', subscribeParams());
    expect(errorOf(refused)).toMatchObject({ code: -32024, data: { requiredScope: 'sales:read' } });
    expect(h.seen).toEqual([]);
    expect(JSON.stringify(refused.body)).not.toMatch(/webhooks:write/);
  });

  it('needs a signed-in principal (forbidden), before any read', async () => {
    const api = fakeApi();
    const anonymous = await post(api.client, 'events/subscribe', subscribeParams(), null);
    expect(errorOf(anonymous).code).toBe(-32024);
    expect(api.calls).toEqual([]);
    expect(h.seen).toEqual([]);
  });

  it('starts from the client’s cursor when it gives one, and refuses one this server did not issue', async () => {
    const api = fakeApi();
    const cursor = encodeCursor({ t: '2026-12-27T00:00:00.000Z', ids: [] });
    const out = resultOf<{ cursor: string }>(await post(api.client, 'events/subscribe', subscribeParams({ cursor })));
    expect(out.cursor).toBe(cursor);
    expect(errorOf(await post(api.client, 'events/subscribe', subscribeParams({ cursor: 'garbage' }))).code).toBe(-32602);
  });

  it('is idempotent on (principal, url, name, arguments): the same id, and a refresh reports delivery status', async () => {
    const api = fakeApi();
    const first = resultOf<{ id: string; deliveryStatus?: unknown }>(
      await post(api.client, 'events/subscribe', subscribeParams()),
    );
    const again = resultOf<{ id: string; deliveryStatus?: unknown }>(
      await post(api.client, 'events/subscribe', subscribeParams()),
    );
    expect(again.id).toBe(first.id);
    expect(first.deliveryStatus).toBeUndefined();
    expect(again.deliveryStatus).toEqual({ active: true, lastDeliveryAt: null, lastError: null });
    // Another URL, other arguments, another account: each its own subscription.
    const ids = new Set([first.id]);
    for (const [params, who] of [
      [subscribeParams({ delivery: { url: 'https://hooks.example.com/mcp/b', secret: SECRET } }), 'alice'],
      [subscribeParams({ arguments: { platform: 'etsy' } }), 'alice'],
      [subscribeParams(), 'bob'],
    ] as const) {
      ids.add(resultOf<{ id: string }>(await post(api.client, 'events/subscribe', params, who)).id);
    }
    expect(ids.size).toBe(4);
  });

  it('refuses what the spec refuses, as invalid params, before the host is asked', async () => {
    const api = fakeApi();
    const bad: Record<string, Record<string, unknown>> = {
      'no delivery': { name: SALE },
      'http url': subscribeParams({ delivery: { url: 'http://hooks.example.com/a', secret: SECRET } }),
      'not a url': subscribeParams({ delivery: { url: 'hooks.example.com/a', secret: SECRET } }),
      'credentials in the url': subscribeParams({ delivery: { url: 'https://u:p@hooks.example.com/a', secret: SECRET } }),
      'a url too long': subscribeParams({ delivery: { url: `https://hooks.example.com/${'a'.repeat(2100)}`, secret: SECRET } }),
      'no secret': subscribeParams({ delivery: { url: URL_A } }),
      'a secret that is not whsec_': subscribeParams({ delivery: { url: URL_A, secret: 'hunter2hunter2hunter2hunter2hunter2' } }),
      'a secret too short': subscribeParams({ delivery: { url: URL_A, secret: `whsec_${Buffer.alloc(8).toString('base64')}` } }),
      'another mode': subscribeParams({ delivery: { mode: 'push', url: URL_A, secret: SECRET } }),
      'an unknown argument': subscribeParams({ arguments: { buyer: 'x' } }),
      'a ttl that is not a duration': subscribeParams({ ttlMs: -5 }),
    };
    for (const [label, params] of Object.entries(bad)) {
      expect(errorOf(await post(api.client, 'events/subscribe', params)).code, label).toBe(-32602);
    }
    expect(errorOf(await post(api.client, 'events/subscribe', subscribeParams({ name: 'crossly.nope' }))).code).toBe(-32023);
    expect(h.seen).toEqual([]);
  });

  it('passes ttlMs null and absent through for the host to grant', async () => {
    const api = fakeApi();
    await post(api.client, 'events/subscribe', subscribeParams({ ttlMs: null }));
    await post(api.client, 'events/subscribe', subscribeParams());
    expect(h.seen.map((r) => r.ttlMs)).toEqual([null, undefined]);
  });

  it('passes the host’s own refusal on: a limit, a failed endpoint verification', async () => {
    const { EventsError } = await import('@modelcontextprotocol/server/ext/events');
    const api = fakeApi();
    setEventWebhooksHost({
      ...h.host,
      subscribe: async () => {
        throw new EventsError('callbackEndpointError', 'Webhook endpoint verification failed: challenge_failed', {
          reason: 'challenge_failed',
        });
      },
    });
    expect(errorOf(await post(api.client, 'events/subscribe', subscribeParams()))).toMatchObject({
      code: -32027,
      data: { reason: 'challenge_failed' },
    });
    setEventWebhooksHost({
      ...h.host,
      subscribe: async () => {
        throw new EventsError('resourceExhausted', 'limit', { limit: 'principalSubscriptions', max: 20 });
      },
    });
    expect(errorOf(await post(api.client, 'events/subscribe', subscribeParams()))).toMatchObject({
      code: -32025,
      data: { limit: 'principalSubscriptions', max: 20 },
    });
  });
});

describe('events/unsubscribe', () => {
  it('ends the caller’s subscription by its key, and says not found for one it does not hold', async () => {
    const api = fakeApi();
    await post(api.client, 'events/subscribe', subscribeParams());
    const target = { name: SALE, delivery: { url: URL_A } };
    // Another account naming the same url, name and arguments reaches nothing.
    expect(errorOf(await post(api.client, 'events/unsubscribe', target, 'bob')).code).toBe(-32023);
    expect(h.subs.size).toBe(1);
    const out = await post(api.client, 'events/unsubscribe', target);
    expect(resultOf<Record<string, unknown>>(out)).toMatchObject({ resultType: 'complete' });
    expect(h.subs.size).toBe(0);
    expect(errorOf(await post(api.client, 'events/unsubscribe', target)).code).toBe(-32023);
    expect(errorOf(await post(api.client, 'events/unsubscribe', target, null)).code).toBe(-32024);
  });

  it('never takes a subscription id as input', async () => {
    const api = fakeApi();
    const { id } = resultOf<{ id: string }>(await post(api.client, 'events/subscribe', subscribeParams()));
    expect(errorOf(await post(api.client, 'events/unsubscribe', { name: SALE, id })).code).toBe(-32602);
    expect(h.subs.size).toBe(1);
  });
});

describe('what a webhook host does not change', () => {
  it('polls exactly as without one', async () => {
    const api = fakeApi();
    const poll = resultOf<{ events: unknown[]; cursor: string }>(
      await post(api.client, 'events/poll', { name: SALE, cursor: null }),
    );
    expect(poll.events).toEqual([]);
    expect(decodeCursor(poll.cursor)).toEqual({ t: '2026-12-28T10:01:00.000Z', ids: ['s1'] });
  });

  it('answers an older-revision request for the webhook methods as an unknown method', async () => {
    const { client } = fakeApi();
    for (const method of ['events/subscribe', 'events/unsubscribe', 'events/list']) {
      const out = await handleHostedMcpPost({ client, principal: 'alice', body: { jsonrpc: '2.0', id: 2, method } });
      expect((out.body as { error: { code: number } }).error.code, method).toBe(-32601);
    }
    expect(h.seen).toEqual([]);
  });

  it('refuses the methods as unsupported again once the host is removed', async () => {
    setEventWebhooksHost(null);
    const { client } = fakeApi();
    expect(errorOf(await post(client, 'events/subscribe', subscribeParams())).code).toBe(-32026);
    const { events } = resultOf<{ events: { delivery: string[] }[] }>(await post(client, 'events/list'));
    for (const event of events) expect(event.delivery).toEqual(['poll']);
  });
});

describe('subscriptionIdOf', () => {
  it('is deterministic over the key, whatever the order of the arguments’ keys', () => {
    const id = subscriptionIdOf('owner', URL_A, SALE, { platform: 'ebay', b: 1 });
    expect(subscriptionIdOf('owner', URL_A, SALE, { b: 1, platform: 'ebay' })).toBe(id);
    expect(subscriptionIdOf('other', URL_A, SALE, { platform: 'ebay', b: 1 })).not.toBe(id);
    expect(canonicalJson({ b: [2, { d: 1, c: 2 }], a: null })).toBe('{"a":null,"b":[2,{"c":2,"d":1}]}');
  });

  it('knows a Standard Webhooks secret', () => {
    expect(isStandardWebhookSecret(SECRET)).toBe(true);
    expect(isStandardWebhookSecret('whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw')).toBe(true);
    for (const bad of [undefined, 42, '', 'whsec_', 'whsec_abc', SECRET.replace('whsec_', 'secret_')]) {
      expect(isStandardWebhookSecret(bad), String(bad)).toBe(false);
    }
  });
});
