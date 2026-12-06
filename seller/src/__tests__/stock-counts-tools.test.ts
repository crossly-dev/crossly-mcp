/** The stock count tools map onto /v1/inventory/stock-counts, /:id, /:id/variance and /:id/apply. */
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

const { stockCountsTools } = await import('../tools/stock-counts.js');
const tool = (name: string) => stockCountsTools.find((t) => t.name === name)!;

describe('stock count tools', () => {
  it('list_stock_counts passes only the filters given', async () => {
    calls.length = 0;
    await tool('list_stock_counts').handler({});
    await tool('list_stock_counts').handler({ status: 'reviewing', limit: 5 });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/inventory/stock-counts', arg: undefined },
      { m: 'GET', path: '/v1/inventory/stock-counts', arg: { status: 'reviewing', limit: '5' } },
    ]);
  });

  it('get_stock_count and get_stock_count_variance read the count, url-encoding its id', async () => {
    calls.length = 0;
    await tool('get_stock_count').handler({ countId: 'c 1' });
    await tool('get_stock_count_variance').handler({ countId: 'c 1' });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/inventory/stock-counts/c%201', arg: undefined },
      { m: 'GET', path: '/v1/inventory/stock-counts/c%201/variance', arg: undefined },
    ]);
  });

  it('apply_stock_count posts the options and passes the idempotency key through', async () => {
    calls.length = 0;
    await tool('apply_stock_count').handler({ countId: 'c 1', onlyCounted: true, idempotencyKey: 'k1' });
    expect(calls).toEqual([{ m: 'POST', path: '/v1/inventory/stock-counts/c%201/apply', arg: { onlyCounted: true }, key: 'k1' }]);
    expect(tool('apply_stock_count').inputSchema).toMatchObject({ required: ['countId'] });
  });
});
