/**
 * The Vault Shares tools hit their literal v1 paths (ids from destructured
 * args, bodies without the id), every argument is described (registration and
 * name uniqueness: registry.test.ts).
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

const { vaultMarketsSharesTools } = await import('../tools/vault-markets-shares.js');
const tool = (name: string) => vaultMarketsSharesTools.find((t) => t.name === name)!;

describe('Vault Shares tools', () => {
  it('describe every argument', () => {
    for (const t of vaultMarketsSharesTools) {
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('reach their paths', async () => {
    calls.length = 0;
    await tool('get_vault_shares_rules').handler({});
    await tool('list_hub_vault_share_series').handler({ status: 'offering', limit: undefined });
    await tool('get_hub_vault_share_series').handler({ seriesId: 's 1' });
    await tool('get_vault_share_book').handler({ seriesId: 's1' });
    await tool('get_vault_share_tape').handler({ seriesId: 's1' });
    await tool('get_my_hub_vault_shares').handler({});
    await tool('get_vault_share_world_tiles').handler({});
    await tool('list_my_vault_share_subscriptions').handler({});
    await tool('get_vault_shares_investor').handler({});
    await tool('open_vault_shares_investor').handler({ acceptTerms: 'vs-1' });
    await tool('preview_vault_shares_fractionalize').handler({ vaultItemId: 'u1' });
    await tool('propose_vault_share_series').handler({ vaultItemId: 'u1' });
    await tool('withdraw_vault_share_proposal').handler({ seriesId: 's1' });
    await tool('subscribe_vault_shares').handler({ seriesId: 's1', shares: 10 });
    await tool('cancel_vault_share_subscription').handler({ subscriptionId: 'x1' });
    await tool('list_my_vault_share_orders').handler({ open: true });
    await tool('place_vault_share_order').handler({ seriesId: 's1', side: 'buy', type: 'limit', shares: 2, limitCents: 500 });
    await tool('cancel_vault_share_order').handler({ orderId: 'o1' });
    await tool('offer_vault_share_buyout').handler({ seriesId: 's1', offerCents: 110000 });
    await tool('vote_vault_share_buyout').handler({ buyoutId: 'b1', choice: 'no' });
    await tool('fund_vault_share_buyout').handler({ buyoutId: 'b1' });
    await tool('withdraw_vault_share_buyout').handler({ buyoutId: 'b1' });
    await tool('recombine_vault_shares').handler({ seriesId: 's1', withdrawSpeed: 'express' });
    await tool('get_vault_shares_paper_account').handler({});
    await tool('get_vault_shares_paper_book').handler({ seriesId: 's1' });
    await tool('place_vault_shares_paper_order').handler({ seriesId: 's1', side: 'sell', type: 'market', shares: 1 });
    await tool('cancel_vault_shares_paper_order').handler({ orderId: 'p1' });
    await tool('subscribe_vault_shares_paper').handler({ seriesId: 's1', shares: 3 });
    await tool('reset_vault_shares_paper').handler({});
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/vault-markets/shares',
      'GET /v1/vault-markets/shares/series',
      'GET /v1/vault-markets/shares/series/s%201',
      'GET /v1/vault-markets/shares/series/s1/book',
      'GET /v1/vault-markets/shares/series/s1/tape',
      'GET /v1/vault-markets/shares/me',
      'GET /v1/vault-markets/shares/world',
      'GET /v1/vault-markets/shares/subscriptions',
      'GET /v1/vault-markets/shares/investor',
      'POST /v1/vault-markets/shares/investor',
      'GET /v1/vault-markets/shares/preview',
      'POST /v1/vault-markets/shares/series',
      'POST /v1/vault-markets/shares/series/s1/withdraw-proposal',
      'POST /v1/vault-markets/shares/series/s1/subscribe',
      'POST /v1/vault-markets/shares/subscriptions/x1/cancel',
      'GET /v1/vault-markets/shares/orders',
      'POST /v1/vault-markets/shares/series/s1/orders',
      'POST /v1/vault-markets/shares/orders/o1/cancel',
      'POST /v1/vault-markets/shares/series/s1/buyouts',
      'POST /v1/vault-markets/shares/buyouts/b1/vote',
      'POST /v1/vault-markets/shares/buyouts/b1/fund',
      'POST /v1/vault-markets/shares/buyouts/b1/withdraw',
      'POST /v1/vault-markets/shares/series/s1/recombine',
      'GET /v1/vault-markets/shares/paper',
      'GET /v1/vault-markets/shares/paper/series/s1/book',
      'POST /v1/vault-markets/shares/paper/series/s1/orders',
      'POST /v1/vault-markets/shares/paper/orders/p1/cancel',
      'POST /v1/vault-markets/shares/paper/series/s1/subscribe',
      'POST /v1/vault-markets/shares/paper/reset',
    ]);
    expect(calls[1]!.query).toEqual({ status: 'offering' });
    expect(calls[13]!.body).toEqual({ shares: 10 });
    expect(calls[16]!.body).toEqual({ side: 'buy', type: 'limit', shares: 2, limitCents: 500 });
    expect(calls[19]!.body).toEqual({ choice: 'no' });
    expect(calls[22]!.body).toEqual({ withdraw: { speed: 'express' } });
  });
});
