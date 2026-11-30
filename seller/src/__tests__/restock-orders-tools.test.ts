/** The restock purchase order tools map onto /v1/restock-orders, /:id, /:id/receive and /:id/pay-with-funding. */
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
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'PATCH', path, arg: body, key });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ m: 'DELETE', path, key });
    return {};
  }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { restockOrdersTools } = await import('../tools/restock-orders.js');
const tool = (name: string) => restockOrdersTools.find((t) => t.name === name)!;

describe('restock order tools', () => {
  it('list_restock_orders passes only the filters given', async () => {
    calls.length = 0;
    await tool('list_restock_orders').handler({});
    await tool('list_restock_orders').handler({ status: 'ordered', limit: 5 });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/restock-orders', arg: undefined },
      { m: 'GET', path: '/v1/restock-orders', arg: { status: 'ordered', limit: '5' } },
    ]);
  });

  it('create, update and delete send the body without the id or the idempotency key', async () => {
    calls.length = 0;
    await tool('create_restock_order').handler({ supplierName: 'Acme', lines: [{ inventoryItemId: 'i', qty: 1, unitCostCents: 5 }], idempotencyKey: 'k' });
    await tool('update_restock_order').handler({ orderId: 'po 1', status: 'closed' });
    await tool('delete_restock_order').handler({ orderId: 'po 1', idempotencyKey: 'k2' });
    expect(calls).toEqual([
      { m: 'POST', path: '/v1/restock-orders', arg: { supplierName: 'Acme', lines: [{ inventoryItemId: 'i', qty: 1, unitCostCents: 5 }] }, key: 'k' },
      { m: 'PATCH', path: '/v1/restock-orders/po%201', arg: { status: 'closed' }, key: undefined },
      { m: 'DELETE', path: '/v1/restock-orders/po%201', key: 'k2' },
    ]);
  });

  it('receive and pay post to their own routes', async () => {
    calls.length = 0;
    await tool('get_restock_order').handler({ orderId: 'po 1' });
    await tool('receive_restock_order').handler({ orderId: 'po 1', lines: [{ lineId: 'l', qty: 2 }], idempotencyKey: 'r' });
    await tool('pay_restock_order_with_funding').handler({ orderId: 'po 1', acceptedAprBps: 1500 });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/restock-orders/po%201', arg: undefined },
      { m: 'POST', path: '/v1/restock-orders/po%201/receive', arg: { lines: [{ lineId: 'l', qty: 2 }] }, key: 'r' },
      { m: 'POST', path: '/v1/restock-orders/po%201/pay-with-funding', arg: { acceptedAprBps: 1500 }, key: undefined },
    ]);
    expect(tool('receive_restock_order').inputSchema).toMatchObject({ required: ['orderId', 'lines'] });
  });
});
