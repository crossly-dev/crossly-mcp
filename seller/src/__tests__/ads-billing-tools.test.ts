/**
 * Ads funds / billing / settings tools: routed to /v1/sponsored-ads/{funds,billing/*,settings}; a top-up link only
 * asks for a Checkout session and carries the idempotency key (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PATCH', path, body });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
}));

const { adsBillingTools } = await import('../tools/ads-billing.js');
const tool = (name: string) => adsBillingTools.find((t) => t.name === name)!;

describe('ads billing tools', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('reads settings, funds, history and statements', async () => {
    await tool('get_ads_settings').handler({});
    await tool('get_ads_funds').handler({ refresh: true });
    await tool('list_ads_billing_history').handler({ kind: 'topup' });
    await tool('list_ads_statements').handler({});
    await tool('list_ads_statements').handler({ month: '2026-11' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/sponsored-ads/settings',
      'GET /v1/sponsored-ads/funds',
      'GET /v1/sponsored-ads/billing/history',
      'GET /v1/sponsored-ads/billing/statements',
      'GET /v1/sponsored-ads/billing/statements/2026-11',
    ]);
    expect(calls[1]!.query).toEqual({ refresh: 'true' });
  });

  it('updates settings and makes a top-up link with its idempotency key', async () => {
    await tool('update_ads_settings').handler({ adsPaused: true });
    await tool('create_ads_topup_link').handler({ amountCents: 2500, idempotencyKey: 'k1' });
    expect(calls[0]).toMatchObject({ verb: 'PATCH', path: '/v1/sponsored-ads/settings', body: { adsPaused: true } });
    expect(calls[1]).toMatchObject({ verb: 'POST', path: '/v1/sponsored-ads/billing/topup-link', body: { amountCents: 2500 }, key: 'k1' });
  });
});
