/** The inventory locations tools map onto /v1/locations[/:id[/contents]] and /v1/inventory/move. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string; store?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'PATCH', path, arg: body, key });
    return {};
  }),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ m: 'DELETE', path, key });
    return {};
  }),
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ m: 'GET', path, arg: rest, store: storefrontId as string | undefined });
    return {};
  }),
  storeSend: vi.fn(async (method: string, path: string, args?: Record<string, unknown>, key?: string) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ m: method, path, arg: rest, key, store: storefrontId as string | undefined });
    return {};
  }),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'store' } },
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { inventoryLocationTools } = await import('../tools/inventory-locations.js');
const tool = (name: string) => inventoryLocationTools.find((t) => t.name === name)!;

describe('inventory locations tools', () => {
  it('list_locations reads the store list, archived only when asked', async () => {
    calls.length = 0;
    await tool('list_locations').handler({});
    await tool('list_locations').handler({ archived: true, storefrontId: 's1' });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/locations', arg: {}, store: undefined },
      { m: 'GET', path: '/v1/locations', arg: { archived: 'true' }, store: 's1' },
    ]);
  });

  it('get_location_contents encodes the id', async () => {
    calls.length = 0;
    await tool('get_location_contents').handler({ id: 'loc 1' });
    expect(calls).toEqual([{ m: 'GET', path: '/v1/locations/loc%201/contents', arg: undefined }]);
  });

  it('create, update and archive go to their routes with the idempotency key', async () => {
    calls.length = 0;
    await tool('create_location').handler({ code: 'A-1', kind: 'bin', idempotencyKey: 'k1' });
    await tool('update_location').handler({ id: 'l1', capacity: 40, idempotencyKey: 'k2' });
    await tool('archive_location').handler({ id: 'l1' });
    expect(calls).toEqual([
      { m: 'POST', path: '/v1/locations', arg: { code: 'A-1', kind: 'bin' }, key: 'k1', store: undefined },
      { m: 'PATCH', path: '/v1/locations/l1', arg: { capacity: 40 }, key: 'k2' },
      { m: 'DELETE', path: '/v1/locations/l1', key: undefined },
    ]);
  });

  it('move_items posts the ids and the location', async () => {
    calls.length = 0;
    await tool('move_items').handler({ ids: ['i1'], locationId: null, idempotencyKey: 'k3' });
    expect(calls).toEqual([{ m: 'POST', path: '/v1/inventory/move', arg: { ids: ['i1'], locationId: null }, key: 'k3' }]);
    expect(tool('move_items').inputSchema).toMatchObject({ required: ['locationId'] });
  });
});
