/**
 * The buyer Vault Shares reads: GET only, their literal v1 paths, every argument described.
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
const tool = (name: string) => vaultTools.find((t) => t.name === name)!;

describe('buyer Vault Shares tools', () => {
  it('reach their paths with GET', async () => {
    calls.length = 0;
    await tool('get_my_vault_shares').handler({});
    await tool('list_vault_share_series').handler({ status: 'offering' });
    await tool('get_vault_share_series').handler({ seriesId: 's 1' });
    expect(calls.map((c) => c.path)).toEqual([
      '/v1/buyer/vault-markets/shares',
      '/v1/buyer/vault-markets/shares/series',
      '/v1/buyer/vault-markets/shares/series/s%201',
    ]);
    expect(calls[1]!.query).toEqual({ status: 'offering', bookKey: undefined, limit: undefined });
  });

  it('describe every argument', () => {
    for (const name of ['get_my_vault_shares', 'list_vault_share_series', 'get_vault_share_series']) {
      const props = (tool(name).inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [k, v] of Object.entries(props)) expect(v.description, `${name}.${k}`).toBeTruthy();
    }
  });
});
