/** The inventory kit tools map onto GET / PUT /v1/inventory/:id/kit. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'PUT', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPost: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { inventoryKitsTools } = await import('../tools/inventory-kits.js');
const tool = (name: string) => inventoryKitsTools.find((t) => t.name === name)!;

describe('inventory kit tools', () => {
  it('get_inventory_kit reads the kit', async () => {
    calls.length = 0;
    await tool('get_inventory_kit').handler({ inventoryItemId: 'k 1' });
    expect(calls).toEqual([{ m: 'GET', path: '/v1/inventory/k%201/kit', arg: undefined }]);
  });

  it('set_inventory_kit puts the contents without the id or idempotency key', async () => {
    calls.length = 0;
    const components = [{ componentItemId: 'c1', qty: 2 }];
    await tool('set_inventory_kit').handler({ inventoryItemId: 'k1', components, syncMarketplaces: false, idempotencyKey: 'i1' });
    expect(calls).toEqual([
      { m: 'PUT', path: '/v1/inventory/k1/kit', arg: { components, syncMarketplaces: false }, key: 'i1' },
    ]);
  });
});
