/**
 * Billing tools (spec SC3): every store has its own plan, so usage, invoices and the upgrade name the store with
 * `storefrontId`, sent as X-Storefront-Id (storeGet/storeSend), never in the query or body
 * (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(
  () => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown; store?: unknown }>,
);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'POST', path, body });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'store' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...query } = args ?? {};
    calls.push({ verb: 'GET', path, query, store: storefrontId });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...body } = args ?? {};
    calls.push({ verb, path, body, store: storefrontId });
    return {};
  }),
}));

const { accountTools } = await import('../tools/account.js');

function tool(name: string) {
  const t = accountTools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
}

const STORE = '6f1d2c4e-8a0b-4c6d-9e2f-1a3b5c7d9e0f';

describe('billing tools', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('get_billing_usage reads the named store', async () => {
    await tool('get_billing_usage').handler({ storefrontId: STORE });
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/billing/usage', query: {}, store: STORE }]);
  });

  it('get_billing_usage_policy reads the named store', async () => {
    await tool('get_billing_usage_policy').handler({ storefrontId: STORE });
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/billing/usage-policy', query: {}, store: STORE }]);
  });

  it('set_billing_usage_policy PUTs the choice with the store as the header', async () => {
    await tool('set_billing_usage_policy').handler({ storefrontId: STORE, atLimit: 'pause_low_priority' });
    expect(calls).toEqual([
      { verb: 'PUT', path: '/v1/billing/usage-policy', body: { atLimit: 'pause_low_priority' }, store: STORE },
    ]);
  });

  it('list_invoices passes the filters as the query and the store as the header', async () => {
    await tool('list_invoices').handler({ storefrontId: STORE, status: 'paid', from: '2026-01-01', min: 500, cursor: 'c1' });
    expect(calls).toEqual([
      {
        verb: 'GET',
        path: '/v1/billing/invoices',
        query: { status: 'paid', from: '2026-01-01', min: 500, cursor: 'c1' },
        store: STORE,
      },
    ]);
  });

  it('start_plan_upgrade acts on the named store and forwards separate', async () => {
    await tool('start_plan_upgrade').handler({ tier: 'pro', interval: 'yearly', separate: true, storefrontId: STORE });
    expect(calls).toEqual([
      { verb: 'POST', path: '/v1/billing/upgrade', body: { tier: 'pro', interval: 'yearly', separate: true }, store: STORE },
    ]);
  });

  it('start_plan_upgrade with no store leaves it to the default store', async () => {
    await tool('start_plan_upgrade').handler({ tier: 'starter' });
    expect(calls).toEqual([{ verb: 'POST', path: '/v1/billing/upgrade', body: { tier: 'starter' }, store: undefined }]);
  });

  it('every store-scoped billing tool offers storefrontId', () => {
    for (const name of ['get_billing_usage', 'list_invoices', 'start_plan_upgrade']) {
      const props = (tool(name).inputSchema as { properties: Record<string, unknown> }).properties;
      expect(props, name).toHaveProperty('storefrontId');
    }
  });
});
