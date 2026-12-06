/** The stock adjustment tools map onto POST /v1/inventory/:id/adjust and GET /v1/inventory/adjustments. */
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

const { stockAdjustmentsTools } = await import('../tools/stock-adjustments.js');
const tool = (name: string) => stockAdjustmentsTools.find((t) => t.name === name)!;

describe('stock adjustment tools', () => {
  it('adjust_stock posts the body without the item id or idempotency key', async () => {
    calls.length = 0;
    await tool('adjust_stock').handler({ inventoryItemId: 'i 1', delta: -1, reason: 'lost', note: 'gone', idempotencyKey: 'k1' });
    expect(calls).toEqual([
      { m: 'POST', path: '/v1/inventory/i%201/adjust', arg: { delta: -1, reason: 'lost', note: 'gone' }, key: 'k1' },
    ]);
  });

  it('list_stock_adjustments passes only the filters given', async () => {
    calls.length = 0;
    await tool('list_stock_adjustments').handler({});
    await tool('list_stock_adjustments').handler({ reason: 'damaged', from: '2026-01-01', limit: 5 });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/inventory/adjustments', arg: undefined },
      { m: 'GET', path: '/v1/inventory/adjustments', arg: { reason: 'damaged', from: '2026-01-01', limit: '5' } },
    ]);
  });

  it('only offers the reasons a seller may send to adjust_stock', () => {
    const props = tool('adjust_stock').inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(props.reason!.enum).not.toContain('sold');
    expect(props.reason!.enum).toContain('written_off');
  });
});
