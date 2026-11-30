/**
 * orders_ship_groups_*: routed to /v1/orders/ship-groups, the key stays in the path, the rest is the body.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => { calls.push({ verb: 'GET', path }); return {}; }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'POST', path, body, key }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { orderShipGroups } = await import('../tools/orders/ship-groups.js');
const tool = (name: string) => orderShipGroups.find((t) => t.name === name)!;

beforeEach(() => { calls.length = 0; });

describe('orders_ship_groups tools', () => {
  it('lists, reads and buys over v1', async () => {
    await tool('orders_ship_groups_list').handler({});
    await tool('orders_ship_groups_get').handler({ key: 'a-0123456789abcdef' });
    await tool('orders_ship_groups_buy_label').handler({ key: 'a-0123456789abcdef', rateId: 'r1', idempotencyKey: 'k1' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/orders/ship-groups' },
      { verb: 'GET', path: '/v1/orders/ship-groups/a-0123456789abcdef' },
      { verb: 'POST', path: '/v1/orders/ship-groups/a-0123456789abcdef/label', body: { rateId: 'r1' }, key: 'k1' },
    ]);
  });

  it('tells the agent to quote the lead first and never names a shipping vendor', () => {
    const d = tool('orders_ship_groups_buy_label').description;
    expect(d).toContain('leadOrderId');
    expect(d).toContain('order_rates');
    expect(d).not.toMatch(/shippo|easypost/i);
  });
});
