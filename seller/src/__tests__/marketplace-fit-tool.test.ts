/**
 * get_marketplace_fit: routed to POST /v1/listings/marketplace-fit with only the fields given.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; body?: unknown }>);
vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body?: unknown) => {
    calls.push({ path, body });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
}));

const { listingsTools } = await import('../tools/listings.js');
const tool = listingsTools.find((t) => t.name === 'get_marketplace_fit')!;

describe('get_marketplace_fit', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('posts listing ids or a described item', async () => {
    await tool.handler({ listingIds: ['L1', 'L2'] });
    await tool.handler({ categoryId: 'Shoes', price: 80, platforms: ['ebay'] });
    expect(calls).toEqual([
      { path: '/v1/listings/marketplace-fit', body: { listingIds: ['L1', 'L2'] } },
      { path: '/v1/listings/marketplace-fit', body: { categoryId: 'Shoes', price: 80, platforms: ['ebay'] } },
    ]);
  });
});
