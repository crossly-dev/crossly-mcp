/**
 * check_listing_readiness: routed to GET /v1/listings/:id/readiness, platforms joined into the query
 * (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; query?: unknown }>);
vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ path, query });
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
}));

const { listingsTools } = await import('../tools/listings.js');
const tool = listingsTools.find((t) => t.name === 'check_listing_readiness')!;

describe('check_listing_readiness', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('reads one listing, every marketplace or the ones asked', async () => {
    await tool.handler({ listingId: 'L 1' });
    await tool.handler({ listingId: 'L1', platforms: ['ebay', 'mercari'] });
    expect(calls).toEqual([
      { path: '/v1/listings/L%201/readiness', query: {} },
      { path: '/v1/listings/L1/readiness', query: { platforms: 'ebay,mercari' } },
    ]);
  });
});
