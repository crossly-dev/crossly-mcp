/** live_destinations maps onto /v1/live/destinations… and /v1/live-streams/:id/destinations. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ m: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body: unknown) => { calls.push({ m: 'POST', path, arg: body }); return {}; }),
  apiPatch: vi.fn(async (path: string, body: unknown) => { calls.push({ m: 'PATCH', path, arg: body }); return {}; }),
  apiPut: vi.fn(async (path: string, body: unknown) => { calls.push({ m: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async (path: string) => { calls.push({ m: 'DELETE', path }); return {}; }),
  storeGet: vi.fn(async (path: string, args?: unknown) => { calls.push({ m: 'GET', path, arg: args }); return {}; }),
  storeSend: vi.fn(async (m: string, path: string, args?: unknown) => { calls.push({ m, path, arg: args }); return {}; }),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'store' } },
}));

const { liveDestinationsTools } = await import('../tools/live-destinations.js');
const run = (args: Record<string, unknown>) => liveDestinationsTools[0]!.handler(args);

describe('live_destinations tool', () => {
  it('lists and creates store-scoped, passing only the fields given', async () => {
    calls.length = 0;
    await run({ action: 'list', storefrontId: 's1' });
    await run({ action: 'create', platform: 'youtube', streamKey: 'abcd-1234', storefrontId: 's1' });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/live/destinations', arg: { storefrontId: 's1' } },
      { m: 'POST', path: '/v1/live/destinations', arg: { storefrontId: 's1', platform: 'youtube', streamKey: 'abcd-1234' } },
    ]);
  });

  it('updates, tests and deletes one destination, url-encoding its id', async () => {
    calls.length = 0;
    await run({ action: 'update', destinationId: 'd 1', enabled: false });
    await run({ action: 'test', destinationId: 'd 1' });
    await run({ action: 'delete', destinationId: 'd 1' });
    expect(calls).toEqual([
      { m: 'PATCH', path: '/v1/live/destinations/d%201', arg: { enabled: false } },
      { m: 'POST', path: '/v1/live/destinations/d%201/test', arg: {} },
      { m: 'DELETE', path: '/v1/live/destinations/d%201' },
    ]);
  });

  it('reads and sets a show’s destinations', async () => {
    calls.length = 0;
    await run({ action: 'show', streamId: 'st' });
    await run({ action: 'set_show', streamId: 'st', destinationIds: ['a', 'b'] });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/live-streams/st/destinations', arg: undefined },
      { m: 'PUT', path: '/v1/live-streams/st/destinations', arg: { destinationIds: ['a', 'b'] } },
    ]);
  });

  it('refuses an action without its id', () => {
    expect(() => run({ action: 'test' })).toThrow(/destinationId/);
    expect(() => run({ action: 'show' })).toThrow(/streamId/);
  });
});
