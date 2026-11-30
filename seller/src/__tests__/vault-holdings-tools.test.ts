/**
 * Hub → Vault → Holdings over MCP: list_my_vault_holdings reads
 * /v1/vault-markets/holdings and quote_vault_holding_withdrawal reads the
 * ship-home quote. Both only read (registration: registry.test.ts). Holdings
 * are per store: `storefrontId` travels as X-Storefront-Id (api.ts storeGet).
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown; store?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string) => {
    calls.push({ verb: 'POST', path });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'Which storefront.' } },
  storeArgs: (args: Record<string, unknown> = {}) => {
    const { storefrontId, ...rest } = args;
    return { storefrontId, rest };
  },
  storeGet: vi.fn(async (path: string, args: Record<string, unknown> = {}) => {
    const { storefrontId, ...rest } = args;
    calls.push({ verb: 'GET', path, arg: rest, store: storefrontId });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args: Record<string, unknown> = {}) => {
    const { storefrontId, ...rest } = args;
    calls.push({ verb, path, arg: rest, store: storefrontId });
    return {};
  }),
}));

const { vaultMarketsSupplyTools } = await import('../tools/vault-markets-supply.js');
const tool = (name: string) => vaultMarketsSupplyTools.find((t) => t.name === name)!;

describe('vault holdings tools', () => {
  it('are both in the supply module', () => {
    for (const name of ['list_my_hub_vault_holdings', 'quote_vault_holding_withdrawal']) {
      expect(vaultMarketsSupplyTools.filter((t) => t.name === name)).toHaveLength(1);
    }
  });

  it('list_my_vault_holdings -> GET /v1/vault-markets/holdings, only the store argument', async () => {
    calls.length = 0;
    expect(Object.keys(tool('list_my_hub_vault_holdings').inputSchema.properties)).toEqual(['storefrontId']);
    await tool('list_my_hub_vault_holdings').handler({});
    await tool('list_my_hub_vault_holdings').handler({ storefrontId: 'store-b' });
    expect(calls.map((c) => `${c.verb} ${c.path} ${String(c.store)}`)).toEqual([
      'GET /v1/vault-markets/holdings undefined',
      'GET /v1/vault-markets/holdings store-b',
    ]);
    expect(calls[1]!.arg).toEqual({});
  });

  it('quote_vault_holding_withdrawal -> GET …/holdings/:id/withdraw-quote, and never charges', async () => {
    calls.length = 0;
    await tool('quote_vault_holding_withdrawal').handler({ id: 'u 1', storefrontId: 'store-b' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/vault-markets/holdings/u%201/withdraw-quote', arg: {}, store: 'store-b' },
    ]);
  });
});
