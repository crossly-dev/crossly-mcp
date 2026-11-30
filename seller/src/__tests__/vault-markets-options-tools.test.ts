/**
 * The fractional options tools hit their literal v1 paths (ids from
 * destructured args, encoded), every argument is described, names are unique.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, body }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { vaultMarketsOptionsTools } = await import('../tools/vault-markets-options.js');
const tool = (name: string) => vaultMarketsOptionsTools.find((t) => t.name === name)!;

describe('fractional options tools', () => {
  it('describe every argument, with unique names', () => {
    expect(new Set(vaultMarketsOptionsTools.map((t) => t.name)).size).toBe(vaultMarketsOptionsTools.length);
    for (const t of vaultMarketsOptionsTools) {
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('reach their paths', async () => {
    calls.length = 0;
    const order = { contractId: 'c1', side: 'buy', quantity: 0.5, quoteMode: 'iv', iv: 0.6 };
    await tool('get_vault_options_overview').handler({});
    await tool('get_hub_vault_option_chain').handler({ underlying: 'a:b/c', expiry: '2026-10-30' });
    await tool('get_hub_vault_option_implied_vol').handler({ underlying: 'pokemon' });
    await tool('get_vault_option_contract').handler({ contractId: 'c 1' });
    await tool('get_vault_option_book').handler({ contractId: 'c1', levels: 5 });
    await tool('list_vault_option_daily_prices').handler({ contractId: 'c1' });
    await tool('get_vault_option_settlement').handler({ contractId: 'c1' });
    await tool('quote_vault_option').handler(order);
    await tool('place_vault_option_order').handler(order);
    await tool('cancel_vault_option_order').handler({ orderId: 'o/1' });
    await tool('write_vault_covered_call').handler({ vaultItemId: 'u1', contractId: 'c1', priceCents: 400 });
    await tool('release_vault_covered_unit').handler({ collateralId: 'k1' });
    await tool('place_vault_options_practice_order').handler(order);
    await tool('cancel_vault_options_practice_order').handler({ orderId: 'p1' });
    await tool('reset_vault_options_practice').handler({});
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/vault-markets/options',
      'GET /v1/vault-markets/options/chain/a%3Ab%2Fc',
      'GET /v1/vault-markets/options/iv/pokemon',
      'GET /v1/vault-markets/options/contracts/c%201',
      'GET /v1/vault-markets/options/contracts/c1/book',
      'GET /v1/vault-markets/options/contracts/c1/daily',
      'GET /v1/vault-markets/options/contracts/c1/settlement',
      'POST /v1/vault-markets/options/quote',
      'POST /v1/vault-markets/options/orders',
      'POST /v1/vault-markets/options/orders/o%2F1/cancel',
      'POST /v1/vault-markets/options/covered-calls',
      'POST /v1/vault-markets/options/covered-calls/k1/release',
      'POST /v1/vault-markets/options/practice/orders',
      'POST /v1/vault-markets/options/practice/orders/p1/cancel',
      'POST /v1/vault-markets/options/practice/reset',
    ]);
    expect(calls[1]!.query).toEqual({ expiry: '2026-10-30' });
    expect(calls[4]!.query).toEqual({ levels: 5 });
    expect(calls[8]!.body).toEqual(order);
  });
});

describe('fractional options market-maker and RFQ tools', () => {
  it('describe every argument, reach their paths, and never reuse an options tool name', async () => {
    const { vaultMarketsOptionsMmTools } = await import('../tools/vault-markets-options-mm.js');
    const names = [...vaultMarketsOptionsTools, ...vaultMarketsOptionsMmTools].map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of vaultMarketsOptionsMmTools) {
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
    const mm = (n: string) => vaultMarketsOptionsMmTools.find((t) => t.name === n)!;
    calls.length = 0;
    await mm('list_vault_option_maker_quotes').handler({});
    await mm('set_vault_option_maker_quote').handler({ contractId: 'c1', bid: { priceCents: 100, quantity: 1 } });
    await mm('pull_vault_option_maker_quotes').handler({});
    await mm('heartbeat_vault_option_maker_quotes').handler({});
    await mm('open_vault_option_rfq').handler({ contractId: 'c1', side: 'buy', quantity: 1 });
    await mm('list_vault_option_rfqs').handler({});
    await mm('list_vault_option_rfq_inbox').handler({});
    await mm('get_vault_option_rfq').handler({ rfqId: 'r/1' });
    await mm('respond_vault_option_rfq').handler({ rfqId: 'r1', priceCents: 110 });
    await mm('accept_vault_option_rfq').handler({ rfqId: 'r1', responseId: 'x1' });
    await mm('cancel_vault_option_rfq').handler({ rfqId: 'r1' });
    await mm('withdraw_vault_option_rfq_response').handler({ responseId: 'x 1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/vault-markets/options/mm/quotes',
      'POST /v1/vault-markets/options/mm/quotes',
      'POST /v1/vault-markets/options/mm/quotes/pull',
      'POST /v1/vault-markets/options/mm/heartbeat',
      'POST /v1/vault-markets/options/rfq',
      'GET /v1/vault-markets/options/rfq',
      'GET /v1/vault-markets/options/rfq/inbox',
      'GET /v1/vault-markets/options/rfq/r%2F1',
      'POST /v1/vault-markets/options/rfq/r1/respond',
      'POST /v1/vault-markets/options/rfq/r1/accept',
      'POST /v1/vault-markets/options/rfq/r1/cancel',
      'POST /v1/vault-markets/options/rfq/responses/x%201/withdraw',
    ]);
    expect(calls[8]!.body).toEqual({ priceCents: 110 });
    expect(calls[9]!.body).toEqual({ responseId: 'x1' });
  });
});
