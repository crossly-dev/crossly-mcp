/**
 * Marketplace ads tools: routed to /v1/listing-ads/*; adding by master listing id goes through bulk-add, and a
 * campaign create carries the idempotency key (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PATCH', path, body });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, body });
    return {};
  }),
  apiDelete: vi.fn(async () => ({})),
}));

const { listingAdsTools } = await import('../tools/listing-ads.js');
const tool = (name: string) => listingAdsTools.find((t) => t.name === name)!;

describe('listing ads tools', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('reads programs, campaigns and a listing status', async () => {
    await tool('list_platform_ad_programs').handler({});
    await tool('list_platform_ad_campaigns').handler({ platform: 'ebay', refresh: true });
    await tool('get_listing_ad_status').handler({ listingId: 'L1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/listing-ads/platforms',
      'GET /v1/listing-ads/ebay/campaigns',
      'GET /v1/listing-ads/listings/L1',
    ]);
    expect(calls[1]!.query).toEqual({ refresh: 'true' });
  });

  it('creates, updates and manages listings', async () => {
    await tool('create_platform_ad_campaign').handler({ platform: 'ebay', program: 'promoted_listing_rate', name: 'S', ratePct: 7, idempotencyKey: 'k' });
    await tool('update_platform_ad_campaign').handler({ platform: 'ebay', campaignId: 'c1', status: 'paused' });
    await tool('add_listings_to_platform_campaign').handler({ platform: 'ebay', campaignId: 'c1', platformListingIds: ['p1'], ratePct: 5 });
    await tool('add_listings_to_platform_campaign').handler({ platform: 'depop', campaignId: 'shop', listingIds: ['L1'] });
    await tool('remove_listings_from_platform_campaign').handler({ platform: 'ebay', campaignId: 'c1', platformListingIds: ['p1'] });
    await tool('set_platform_ad_rate').handler({ platform: 'ebay', platformListingId: 'p1', ratePct: 9 });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'POST /v1/listing-ads/ebay/campaigns',
      'PATCH /v1/listing-ads/ebay/campaigns/c1',
      'POST /v1/listing-ads/ebay/campaigns/c1/listings',
      'POST /v1/listing-ads/bulk-add',
      'POST /v1/listing-ads/ebay/campaigns/c1/listings/remove',
      'PUT /v1/listing-ads/ebay/listings/p1/rate',
    ]);
    expect(calls[0]).toMatchObject({ key: 'k', body: { fields: {}, program: 'promoted_listing_rate', name: 'S', ratePct: 7 } });
    expect(calls[1]!.body).toEqual({ status: 'paused' });
    expect(calls[2]!.body).toEqual({ platformListingIds: ['p1'], ratePct: 5 });
    expect(calls[3]!.body).toEqual({ platform: 'depop', campaignId: 'shop', listingIds: ['L1'] });
  });
});
