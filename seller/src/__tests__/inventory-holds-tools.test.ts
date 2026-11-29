/** The inventory holds tools map onto /v1/inventory/:id/holds, /v1/inventory/holds/:holdId/release and /issues. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { inventoryHoldsTools } = await import('../tools/inventory-holds.js');
const tool = (name: string) => inventoryHoldsTools.find((t) => t.name === name)!;

describe('inventory holds tools', () => {
  it('list_inventory_holds reads the item holds, history only when asked', async () => {
    calls.length = 0;
    await tool('list_inventory_holds').handler({ inventoryItemId: 'item 1' });
    await tool('list_inventory_holds').handler({ inventoryItemId: 'item 1', history: true });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/inventory/item%201/holds', arg: undefined },
      { m: 'GET', path: '/v1/inventory/item%201/holds', arg: { history: 'true' } },
    ]);
  });

  it('release_inventory_hold posts the reason and passes the idempotency key through', async () => {
    calls.length = 0;
    await tool('release_inventory_hold').handler({ holdId: 'h 1', reason: 'cancelled', idempotencyKey: 'k1' });
    expect(calls).toEqual([{ m: 'POST', path: '/v1/inventory/holds/h%201/release', arg: { reason: 'cancelled' }, key: 'k1' }]);
    expect(tool('release_inventory_hold').inputSchema).toMatchObject({ required: ['holdId'] });
  });

  it('list_inventory_hold_issues reads the issues route', async () => {
    calls.length = 0;
    await tool('list_inventory_hold_issues').handler({});
    expect(calls).toEqual([{ m: 'GET', path: '/v1/inventory/holds/issues', arg: undefined }]);
  });
});
