/**
 * The buyer Vault Shares round 14 reads: GET only, their literal v1 paths,
 * every argument described, part of vaultTools.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; query?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ path, query }); return {}; }),
  apiPost: vi.fn(async () => { throw new Error('a vault tool never posts'); }),
  apiDelete: vi.fn(async () => { throw new Error('a vault tool never deletes'); }),
  configureClient: vi.fn(),
  requireToken: vi.fn(),
}));

const { vaultTools } = await import('../tools/vault.js');
const { vaultSharesPlusTools } = await import('../tools/vault-shares-plus.js');
const tool = (name: string) => vaultTools.find((t) => t.name === name)!;

describe('buyer Vault Shares round 14 tools', () => {
  it('are in vaultTools once each and describe every argument', () => {
    for (const t of vaultSharesPlusTools) {
      expect(vaultTools.filter((x) => x.name === t.name), t.name).toHaveLength(1);
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('reach their paths with GET', async () => {
    calls.length = 0;
    await tool('get_vault_share_drops').handler({});
    await tool('list_vault_share_baskets').handler({});
    await tool('get_vault_share_basket').handler({ basket: 'grails' });
    await tool('get_vault_share_price_history').handler({ seriesId: 's 1', interval: '1w' });
    await tool('get_vault_share_perks').handler({ seriesId: 's1' });
    await tool('list_my_vault_share_auto_invest').handler({});
    await tool('list_my_vault_share_gifts').handler({});
    expect(calls.map((c) => c.path)).toEqual([
      '/v1/buyer/vault-markets/shares/drops',
      '/v1/buyer/vault-markets/shares/baskets',
      '/v1/buyer/vault-markets/shares/baskets/grails',
      '/v1/buyer/vault-markets/shares/series/s%201/history',
      '/v1/buyer/vault-markets/shares/series/s1/perks',
      '/v1/buyer/vault-markets/shares/auto-invest',
      '/v1/buyer/vault-markets/shares/gifts',
    ]);
    expect(calls[3]!.query).toEqual({ interval: '1w' });
  });
});
