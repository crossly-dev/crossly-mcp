/** The inventory label tools map onto /v1/inventory/labels/print and /print-settings. */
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
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { inventoryLabelsTools } = await import('../tools/inventory-labels.js');
const tool = (name: string) => inventoryLabelsTools.find((t) => t.name === name)!;

describe('inventory label tools', () => {
  it('print_inventory_labels posts the request without the idempotency key', async () => {
    calls.length = 0;
    await tool('print_inventory_labels').handler({ locationIds: ['l1'], template: 'bin_4x6', idempotencyKey: 'i1' });
    expect(calls).toEqual([{ m: 'POST', path: '/v1/inventory/labels/print', arg: { locationIds: ['l1'], template: 'bin_4x6' }, key: 'i1' }]);
  });

  it('reads and sets the store defaults', async () => {
    calls.length = 0;
    await tool('get_inventory_label_settings').handler({});
    await tool('update_inventory_label_settings').handler({ fields: ['sku', 'price'] });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/inventory/labels/print-settings', arg: undefined },
      { m: 'PUT', path: '/v1/inventory/labels/print-settings', arg: { fields: ['sku', 'price'] }, key: undefined },
    ]);
  });
});
