/** The reorder point tools map onto GET /v1/inventory/reorder and PATCH /v1/inventory/:id. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'PATCH', path, arg: body, key });
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { reorderPointsTools } = await import('../tools/reorder-points.js');
const tool = (name: string) => reorderPointsTools.find((t) => t.name === name)!;

describe('reorder point tools', () => {
  it('list_reorder_items reads the To restock list, with an optional limit', async () => {
    calls.length = 0;
    await tool('list_reorder_items').handler({});
    await tool('list_reorder_items').handler({ limit: 20 });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/inventory/reorder', arg: undefined },
      { m: 'GET', path: '/v1/inventory/reorder', arg: { limit: '20' } },
    ]);
  });

  it('set_reorder_point patches the item without its id or idempotency key', async () => {
    calls.length = 0;
    await tool('set_reorder_point').handler({ inventoryItemId: 'i 1', reorderPoint: 3, parLevel: null, idempotencyKey: 'k1' });
    expect(calls).toEqual([
      { m: 'PATCH', path: '/v1/inventory/i%201', arg: { reorderPoint: 3, parLevel: null }, key: 'k1' },
    ]);
  });
});
