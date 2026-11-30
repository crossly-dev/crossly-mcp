/**
 * The Vault Shares round 14 tools hit their literal v1 paths (ids from the
 * args, bodies without them), describe every argument (registration:
 * registry.test.ts).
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

const { vaultMarketsSharesPlusTools } = await import('../tools/vault-markets-shares-plus.js');
const tool = (name: string) => vaultMarketsSharesPlusTools.find((t) => t.name === name)!;

describe('Vault Shares round 14 tools', () => {
  it('describe every argument', () => {
    for (const t of vaultMarketsSharesPlusTools) {
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('reach their paths', async () => {
    calls.length = 0;
    await tool('get_hub_vault_share_drops').handler({ limit: 3 });
    await tool('watch_vault_share_drop').handler({ seriesId: 's 1', kind: 'waitlist', shares: 4 });
    await tool('get_hub_vault_share_price_history').handler({ seriesId: 's1', interval: '1d' });
    await tool('give_vault_shares').handler({ seriesId: 's1', to: '@sam', shares: 2 });
    await tool('respond_vault_share_gift').handler({ giftId: 'g1', action: 'accept' });
    await tool('start_vault_share_auto_invest').handler({ amountCents: 2_500, every: 'monthly', basketId: 'b1', rebalance: true });
    await tool('update_vault_share_auto_invest').handler({ planId: 'p1', status: 'paused' });
    await tool('buy_vault_share_basket').handler({ basket: 'grails', amountCents: 10_000 });
    await tool('book_vault_share_viewing').handler({ dayId: 'd1', guests: 1 });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/vault-markets/shares/drops',
      'POST /v1/vault-markets/shares/series/s%201/watch',
      'GET /v1/vault-markets/shares/series/s1/history',
      'POST /v1/vault-markets/shares/series/s1/gifts',
      'POST /v1/vault-markets/shares/gifts/g1/accept',
      'POST /v1/vault-markets/shares/auto-invest',
      'POST /v1/vault-markets/shares/auto-invest/p1/update',
      'POST /v1/vault-markets/shares/baskets/grails/buy',
      'POST /v1/vault-markets/shares/viewings/d1/book',
    ]);
    expect(calls[1]!.body).toEqual({ kind: 'waitlist', shares: 4 });
    expect(calls[3]!.body).toEqual({ to: '@sam', shares: 2 });
    expect(calls[6]!.body).toEqual({ status: 'paused' });
    expect(calls[7]!.body).toEqual({ amountCents: 10_000 });
  });
});
