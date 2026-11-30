/**
 * The round-14 prediction tools hit their literal v1 paths (ids encoded),
 * describe every argument, name the product, make real money explicit on
 * every tool that moves it, and collide with no other tool's name.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, body: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, body }); return {}; }),
  apiPatch: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PATCH', path, body }); return {}; }),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, body }); return {}; }),
  apiDelete: vi.fn(async (path: string) => { calls.push({ verb: 'DELETE', path }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { vaultMarketsPredictionsQ1Tools } = await import('../tools/vault-markets-predictions-q1.js');
const { vaultMarketsPredictionsTools } = await import('../tools/vault-markets-predictions.js');
const tool = (name: string) => vaultMarketsPredictionsQ1Tools.find((t) => t.name === name)!;

describe('prediction market tools, round 14', () => {
  it('describe every argument and the product', () => {
    for (const t of vaultMarketsPredictionsQ1Tools) {
      expect(t.description, t.name).toMatch(/Prediction markets/);
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('have names unique among the prediction tools', () => {
    const names = [...vaultMarketsPredictionsTools, ...vaultMarketsPredictionsQ1Tools].map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('say REAL MONEY on every tool that can move it', () => {
    for (const name of ['convert_vault_prediction_set', 'accept_vault_prediction_combo', 'amend_vault_prediction_order', 'place_vault_prediction_orders_batch', 'close_vault_prediction_position', 'close_all_vault_prediction_positions']) {
      expect(tool(name).description, name).toMatch(/REAL MONEY/);
    }
    expect(tool('accept_vault_prediction_combo').description).toMatch(/explicit go-ahead/);
  });

  it('reach their paths', async () => {
    calls.length = 0;
    await tool('get_hub_vault_prediction_event').handler({ eventId: 'e 1', venue: 'paper' });
    await tool('convert_vault_prediction_set').handler({ eventId: 'e', kind: 'merge', sets: 1 });
    await tool('quote_vault_prediction_combo').handler({ rfqId: 'r/1', priceCents: 22 });
    await tool('accept_vault_prediction_combo').handler({ rfqId: 'r1', quoteId: 'q1' });
    await tool('edit_vault_prediction_comment').handler({ commentId: 'k1', body: 'x' });
    await tool('delete_vault_prediction_comment').handler({ commentId: 'k1' });
    await tool('set_my_vault_prediction_forecaster').handler({ public: true, displayName: 'Ana' });
    await tool('unfollow_vault_prediction_forecaster').handler({ forecasterId: 'f1' });
    await tool('get_hub_vault_prediction_history').handler({ marketId: 'm', range: '1d' });
    await tool('amend_vault_prediction_order').handler({ orderId: 'o1', quantity: 2 });
    await tool('close_all_vault_prediction_positions').handler({ venue: 'paper' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/vault-markets/predictions/events/e%201',
      'POST /v1/vault-markets/predictions/conversions',
      'POST /v1/vault-markets/predictions/combos/rfqs/r%2F1/quotes',
      'POST /v1/vault-markets/predictions/combos/rfqs/r1/accept',
      'PATCH /v1/vault-markets/predictions/comments/k1',
      'DELETE /v1/vault-markets/predictions/comments/k1',
      'PUT /v1/vault-markets/predictions/forecaster',
      'DELETE /v1/vault-markets/predictions/forecasters/f1/follow',
      'GET /v1/vault-markets/predictions/markets/m/history',
      'POST /v1/vault-markets/predictions/orders/o1/amend',
      'POST /v1/vault-markets/predictions/positions/close-all',
    ]);
    expect(calls[0]!.body).toEqual({ venue: 'paper' });
    expect(calls[2]!.body).toEqual({ priceCents: 22 });
    expect(calls[3]!.body).toEqual({ quoteId: 'q1' });
    expect(calls[8]!.body).toEqual({ range: '1d' });
    expect(calls[9]!.body).toEqual({ quantity: 2 });
  });
});
