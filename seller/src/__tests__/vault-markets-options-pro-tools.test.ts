/**
 * The round-14 options tools (strategies, combo book and RFQ, analytics,
 * risk, roll, auto-close, notices) hit their literal v1 paths, describe every
 * argument and never reuse another tool's name.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, body }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, body }); return {}; }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { vaultMarketsOptionsProTools } = await import('../tools/vault-markets-options-pro.js');
const tool = (name: string) => vaultMarketsOptionsProTools.find((t) => t.name === name)!;

describe('round 14 options tools', () => {
  it('describe every argument', () => {
    for (const t of vaultMarketsOptionsProTools) {
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('reach their paths', async () => {
    calls.length = 0;
    const legs = [
      { contractId: 'a', side: 'buy' },
      { contractId: 'b', side: 'sell' },
    ];
    await tool('list_hub_vault_option_strategies').handler({});
    await tool('preview_vault_option_strategy').handler({ kind: 'straddle', underlying: 'ix', strikes: [100], expiries: ['2026-11-20'] });
    await tool('place_vault_option_strategy').handler({ legs, quantity: 1, limitNetCents: 300 });
    await tool('list_vault_option_strategy_orders').handler({ status: 'all' });
    await tool('cancel_vault_option_strategy').handler({ comboId: 'c/1' });
    await tool('get_vault_option_combo_book').handler({ key: 'k' });
    await tool('open_vault_option_strategy_rfq').handler({ legs, quantity: 1 });
    await tool('list_vault_option_strategy_rfqs').handler({});
    await tool('list_vault_option_strategy_rfq_inbox').handler({});
    await tool('get_vault_option_strategy_rfq').handler({ rfqId: 'r/1' });
    await tool('respond_vault_option_strategy_rfq').handler({ rfqId: 'r1', priceCents: -40 });
    await tool('accept_vault_option_strategy_rfq').handler({ rfqId: 'r1', responseId: 'x' });
    await tool('cancel_vault_option_strategy_rfq').handler({ rfqId: 'r1' });
    await tool('withdraw_vault_option_strategy_rfq_response').handler({ responseId: 'x 1' });
    await tool('get_hub_vault_options_analytics').handler({ underlying: 'a:b', expiry: '2026-11-20' });
    await tool('get_vault_options_risk').handler({ priceShift: 0.1 });
    await tool('roll_vault_option_position').handler({ fromContractId: 'a', toContractId: 'b', limitNetCents: 10 });
    await tool('get_vault_option_auto_close').handler({});
    await tool('set_vault_option_auto_close').handler({ enabled: true });
    await tool('list_vault_option_notices').handler({ limit: 5 });
    await tool('place_vault_option_practice_strategy').handler({ legs, quantity: 1, limitNetCents: 300 });
    await tool('list_vault_option_practice_strategies').handler({});
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/vault-markets/options/strategies',
      'POST /v1/vault-markets/options/strategies/preview',
      'POST /v1/vault-markets/options/combos',
      'GET /v1/vault-markets/options/combos',
      'POST /v1/vault-markets/options/combos/c%2F1/cancel',
      'GET /v1/vault-markets/options/combos/book',
      'POST /v1/vault-markets/options/combos/rfq',
      'GET /v1/vault-markets/options/combos/rfq',
      'GET /v1/vault-markets/options/combos/rfq/inbox',
      'GET /v1/vault-markets/options/combos/rfq/r%2F1',
      'POST /v1/vault-markets/options/combos/rfq/r1/respond',
      'POST /v1/vault-markets/options/combos/rfq/r1/accept',
      'POST /v1/vault-markets/options/combos/rfq/r1/cancel',
      'POST /v1/vault-markets/options/combos/rfq/responses/x%201/withdraw',
      'GET /v1/vault-markets/options/analytics/a%3Ab',
      'GET /v1/vault-markets/options/risk',
      'POST /v1/vault-markets/options/roll',
      'GET /v1/vault-markets/options/auto-close',
      'PUT /v1/vault-markets/options/auto-close',
      'GET /v1/vault-markets/options/notices',
      'POST /v1/vault-markets/options/practice/combos',
      'GET /v1/vault-markets/options/practice/combos',
    ]);
    expect(calls[10]!.body).toEqual({ priceCents: -40 });
    expect(calls[14]!.query).toEqual({ expiry: '2026-11-20' });
  });
});
