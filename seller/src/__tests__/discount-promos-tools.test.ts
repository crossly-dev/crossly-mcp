/** discount_sales_* and offer_rules_* map onto /v1/discounts/sales and /v1/discounts/offer-rules. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ method: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ method: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ method: 'POST', path, arg: body, key });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ method: 'PUT', path, arg: body });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { discountPromoTools } = await import('../tools/discount-promos.js');
const tool = (name: string) => discountPromoTools.find((t) => t.name === name)!;

describe('discount promo tools', () => {
  // The run history is discount_offer_rules_activity: offer_rules_activity is the offer-rules engine's own tool
  // (tools/offer-rules.ts), and tool names are unique across the registry.
  it('names every tool discount_sales_*, offer_rules_* or discount_offer_rules_*', () => {
    for (const t of discountPromoTools) expect(t.name).toMatch(/^(discount_sales|offer_rules|discount_offer_rules)_/);
  });

  it('maps the sales tools, keeping the idempotency key out of the body', async () => {
    calls.length = 0;
    const sale = { name: 'Summer', discountType: 'percent', percentOff: 20, endsAt: '2026-12-01T00:00:00.000Z' };
    await tool('discount_sales_list').handler({ status: 'live' });
    await tool('discount_sales_create').handler({ ...sale, idempotencyKey: 'k1' });
    await tool('discount_sales_end').handler({ id: 's 1' });
    expect(calls).toEqual([
      { method: 'GET', path: '/v1/discounts/sales', arg: { status: 'live' } },
      { method: 'POST', path: '/v1/discounts/sales', arg: sale, key: 'k1' },
      { method: 'POST', path: '/v1/discounts/sales/s%201/end', arg: {}, key: undefined },
    ]);
  });

  it('maps the offer-rule tools', async () => {
    calls.length = 0;
    const rules = { bands: [{ minCents: 0, maxCents: null, percentOff: 10 }], platforms: [{ platform: 'mercari', enabled: true }] };
    await tool('offer_rules_get').handler({});
    await tool('offer_rules_save').handler(rules);
    await tool('offer_rules_send_crossly_now').handler({ percentOff: 15, idempotencyKey: 'k2' });
    expect(calls).toEqual([
      { method: 'GET', path: '/v1/discounts/offer-rules', arg: undefined },
      { method: 'PUT', path: '/v1/discounts/offer-rules', arg: rules },
      { method: 'POST', path: '/v1/discounts/offer-rules/send-now', arg: { percentOff: 15 }, key: 'k2' },
    ]);
  });
});
