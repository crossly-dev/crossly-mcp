/**
 * Spec CW: NFT import from a STORE wallet. sync_store_wallet, store_wallet_holdings, import_store_wallet_nfts and
 * set_store_wallet_auto_import put the wallet id in the path and send the store as X-Storefront-Id (storeGet /
 * storeSend), never as a body or query field the api would ignore.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; store?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    calls.push({ verb: 'GET', path, store: args?.storefrontId });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...body } = args ?? {};
    calls.push({ verb, path, body, store: storefrontId });
    return {};
  }),
}));

const { web3StoreWalletTools } = await import('../tools/web3-store-wallets.js');
const { walletContextTools } = await import('../tools/wallet-contexts.js');
const tool = (name: string) => [...web3StoreWalletTools, ...walletContextTools].find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('store wallet NFT import tools', () => {
  it('sync_store_wallet posts to the wallet path in the store', async () => {
    await tool('sync_store_wallet').handler({ walletId: 'w-1', storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'POST', path: '/v1/web3/store-wallets/w-1/sync', body: {}, store: 'sf-1' }]);
  });

  it('store_wallet_holdings reads the wallet path in the store', async () => {
    await tool('store_wallet_holdings').handler({ walletId: 'w-1', storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/web3/store-wallets/w-1/holdings', store: 'sf-1' }]);
  });

  it('import_store_wallet_nfts sends tokens by identifier', async () => {
    const tokens = [{ chain: 'base', contract: '0xabc', tokenId: '7' }];
    await tool('import_store_wallet_nfts').handler({ walletId: 'w-1', tokens, storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'POST', path: '/v1/web3/store-wallets/w-1/import', body: { tokens }, store: 'sf-1' }]);
  });

  it('store_crossly_nfts reads the store NFTs path in the store', async () => {
    await tool('store_crossly_nfts').handler({ storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/web3/store-wallets/nfts', store: 'sf-1' }]);
  });

  it('set_store_wallet_auto_import sends the store as the header, not a query', async () => {
    await tool('set_store_wallet_auto_import').handler({ walletId: 'w-1', autoImport: false, storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'PATCH', path: '/v1/web3/store-wallets/w-1', body: { autoImport: false }, store: 'sf-1' }]);
  });
});
