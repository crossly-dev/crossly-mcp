/**
 * The prediction-market tools hit their literal v1 paths (ids from
 * destructured args, encoded), describe every argument, say what they are in
 * every description, and make the real-money venue explicit on every tool
 * that can place an order.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, body: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, body }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, body }); return {}; }),
  apiDelete: vi.fn(async (path: string) => { calls.push({ verb: 'DELETE', path }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { vaultMarketsPredictionsTools } = await import('../tools/vault-markets-predictions.js');
const tool = (name: string) => vaultMarketsPredictionsTools.find((t) => t.name === name)!;

describe('prediction market tools', () => {
  it('describe every argument and the product', () => {
    for (const t of vaultMarketsPredictionsTools) {
      expect(t.description, t.name).toMatch(/Prediction markets/);
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('name paper vs live on every order tool', () => {
    for (const name of ['place_vault_prediction_order', 'quote_vault_prediction_order', 'mass_quote_vault_predictions']) {
      const venue = (tool(name).inputSchema.properties.venue as { enum: string[]; description: string });
      expect(venue.enum).toEqual(['paper', 'live']);
      expect(venue.description).toMatch(/REAL MONEY/);
    }
    expect(tool('place_vault_prediction_order').description).toMatch(/REAL MONEY/);
  });

  it('reach their paths', async () => {
    calls.length = 0;
    await tool('get_vault_predictions_home').handler({});
    await tool('get_hub_vault_prediction_market').handler({ marketId: 'm 1' });
    await tool('place_vault_prediction_order').handler({ marketId: 'm', action: 'buy_yes', priceCents: 60, quantity: 1, venue: 'paper' });
    await tool('cancel_vault_prediction_order').handler({ orderId: 'o/1' });
    await tool('dispute_vault_prediction_settlement').handler({ settlementId: 's1', reason: 'wrong' });
    await tool('delete_vault_prediction_alert').handler({ alertId: 'a1' });
    await tool('revoke_vault_prediction_card').handler({ cardId: 'c1' });
    await tool('set_vault_predictions_limits').handler({ dailyLossLimitCents: 1000 });
    await tool('mass_quote_vault_predictions').handler({ quotes: [{ marketId: 'm', yesBidCents: 40, yesAskCents: 45, size: 5 }] });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/vault-markets/predictions',
      'GET /v1/vault-markets/predictions/markets/m%201',
      'POST /v1/vault-markets/predictions/orders',
      'POST /v1/vault-markets/predictions/orders/o%2F1/cancel',
      'POST /v1/vault-markets/predictions/settlements/s1/dispute',
      'DELETE /v1/vault-markets/predictions/alerts/a1',
      'DELETE /v1/vault-markets/predictions/cards/c1',
      'PUT /v1/vault-markets/predictions/limits',
      'POST /v1/vault-markets/predictions/makers/quotes',
    ]);
    expect(calls[4]!.body).toEqual({ reason: 'wrong' });
  });
});
