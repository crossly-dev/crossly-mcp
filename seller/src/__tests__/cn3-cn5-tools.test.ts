/**
 * Spec CN3 / CN5 tools route to their v1 paths: store_nft_marketplaces and set_store_wallet_marketplace (per store),
 * get_grading_settings and update_grading_settings (the Vault's grading defaults).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; store?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'POST', path, body });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, body });
    return {};
  }),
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

const { gradingTools } = await import('../tools/grading.js');
const { web3StoreWalletTools } = await import('../tools/web3-store-wallets.js');
const tool = (name: string) => [...gradingTools, ...web3StoreWalletTools].find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('CN3 store wallet marketplace tools', () => {
  it('store_nft_marketplaces reads the store-scoped statuses', async () => {
    await tool('store_nft_marketplaces').handler({ storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/web3/store-wallets/marketplaces', store: 'sf-1' }]);
  });

  it('set_store_wallet_marketplace puts the wallet and marketplace in the path', async () => {
    await tool('set_store_wallet_marketplace').handler({ walletId: 'w-1', marketplace: 'tensor', enabled: false, storefrontId: 'sf-1' });
    expect(calls).toEqual([
      { verb: 'PUT', path: '/v1/web3/store-wallets/w-1/marketplaces/tensor', body: { enabled: false }, store: 'sf-1' },
    ]);
  });
});

describe('CN5 grading settings tools', () => {
  it('get_grading_settings reads v1', async () => {
    await tool('get_grading_settings').handler({});
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/grading/settings' }]);
  });

  it('update_grading_settings sends the patch', async () => {
    await tool('update_grading_settings').handler({ defaultPrescreen: true, defaultMissMode: 'release' });
    expect(calls).toEqual([
      { verb: 'PUT', path: '/v1/grading/settings', body: { defaultPrescreen: true, defaultMissMode: 'release' } },
    ]);
  });
});
