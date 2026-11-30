/**
 * Crossly Funding tools: routed to /v1/funding/*, and a quote never draws
 * (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(
  () => [] as Array<{ verb: string; path: string; body?: unknown; key?: string; store?: unknown }>,
);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, body });
    return {};
  }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    calls.push({ verb: 'GET', path, store: args?.storefrontId });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args?: Record<string, unknown>, key?: string) => {
    const { storefrontId, ...body } = args ?? {};
    calls.push({ verb, path, body, key, store: storefrontId });
    return {};
  }),
}));

const { fundingTools } = await import('../tools/funding.js');
const tool = (name: string) => fundingTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('funding tools', () => {
  it('are the thirteen named tools', () => {
    expect(fundingTools.map((t) => t.name).sort()).toEqual([
      'apply_for_funding',
      'create_funding_invoice_upload',
      'draw_funding',
      'get_funding_draw_invoice',
      'get_funding_invoice_advance',
      'get_funding_line',
      'get_funding_offer',
      'join_funding_waitlist',
      'list_funding_draws',
      'list_funding_repayments',
      'list_funding_statements',
      'repay_funding',
      'set_funding_autorepay',
    ]);
  });

  it('a quote only quotes — it never draws', async () => {
    await tool('draw_funding').handler({ amountCents: 20_000, quoteOnly: true });
    expect(calls).toEqual([
      { verb: 'POST', path: '/v1/funding/draws/quote', body: { amountCents: 20_000 }, key: undefined },
    ]);
  });

  it('a draw carries its idempotency key', async () => {
    await tool('draw_funding').handler({
      amountCents: 20_000,
      supplierName: 'Acme',
      invoiceRef: 'INV-1',
      acceptedAprBps: 1200,
      idempotencyKey: 'draw-key-1',
    });
    expect(calls[0]).toMatchObject({ verb: 'POST', path: '/v1/funding/draws', key: 'draw-key-1' });
  });

  it('store-scoped tools carry the store as X-Storefront-Id, never in the body', async () => {
    await tool('draw_funding').handler({
      amountCents: 20_000,
      supplierName: 'Acme',
      invoiceRef: 'INV-1',
      acceptedAprBps: 1200,
      idempotencyKey: 'draw-key-2',
      storefrontId: 'store-b',
    });
    await tool('list_funding_draws').handler({ storefrontId: 'store-b' });
    await tool('list_funding_repayments').handler({});
    expect(calls[0]).toMatchObject({ verb: 'POST', path: '/v1/funding/draws', store: 'store-b' });
    expect((calls[0]!.body as Record<string, unknown>).storefrontId).toBeUndefined();
    expect(calls[1]).toMatchObject({ verb: 'GET', path: '/v1/funding/draws', store: 'store-b' });
    expect(calls[2]).toMatchObject({ verb: 'GET', path: '/v1/funding/repayments', store: undefined });
    for (const name of [
      'apply_for_funding',
      'draw_funding',
      'repay_funding',
      'list_funding_draws',
      'list_funding_repayments',
      'create_funding_invoice_upload',
      'get_funding_invoice_advance',
    ]) {
      expect(Object.keys((tool(name).inputSchema as { properties: object }).properties), name).toContain(
        'storefrontId',
      );
    }
  });

  it('routes the rest', async () => {
    await tool('get_funding_offer').handler({});
    await tool('get_funding_line').handler({});
    await tool('repay_funding').handler({ amountCents: 500, idempotencyKey: 'repay-key-1' });
    await tool('set_funding_autorepay').handler({ pct: 25 });
    await tool('list_funding_statements').handler({ month: '2026-10' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/funding/offer',
      'GET /v1/funding/line',
      'POST /v1/funding/repay',
      'PUT /v1/funding/autorepay',
      'GET /v1/funding/statements',
    ]);
  });
});
