/**
 * Track P tools (docs/TRADE-PLATFORM.md §P2 REVISED/§P3): get_payout_identity, create_payout_identity_link,
 * store_wallet_balances and set_default_store_wallet route to their v1 paths (registration: registry.test.ts).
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

const { payoutTools } = await import('../tools/payout.js');
const { web3StoreWalletTools } = await import('../tools/web3-store-wallets.js');
const tool = (name: string) => [...payoutTools, ...web3StoreWalletTools].find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('track P tools', () => {
  it('get_payout_identity reads the store-scoped Stripe verification, fresh passed as a query', async () => {
    await tool('get_payout_identity').handler({ storefrontId: 'sf-1', fresh: '1' });
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/payouts/identity', store: 'sf-1' }]);
  });

  it('create_payout_identity_link posts to the literal link path', async () => {
    await tool('create_payout_identity_link').handler({ storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'POST', path: '/v1/payouts/identity/link', body: {}, store: 'sf-1' }]);
  });

  it('store_wallet_balances reads the store-scoped balances', async () => {
    await tool('store_wallet_balances').handler({ storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'GET', path: '/v1/web3/store-wallets/balances', store: 'sf-1' }]);
  });

  it('set_default_store_wallet puts the wallet id in the path, not the body', async () => {
    await tool('set_default_store_wallet').handler({ walletId: 'w-1', storefrontId: 'sf-1' });
    expect(calls).toEqual([{ verb: 'PUT', path: '/v1/web3/store-wallets/w-1/default', body: {}, store: 'sf-1' }]);
  });
});
