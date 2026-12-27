/** The listing automation tools: one per automation, each on /v1/listings/bulk-automation (or its /preview). */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ path, arg: body, key });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingsAutomation } = await import('../tools/listings/automation.js');
const { listingsTools } = await import('../tools/listings.js');
const tool = (name: string) => listingsAutomation.find((t) => t.name === name)!;

describe('listing automation tools', () => {
  it('are one tool per automation, registered with the listings tools, with no verb switch', () => {
    const names = listingsAutomation.map((t) => t.name);
    expect(names).toEqual([
      'send_offers_to_likers',
      'share_listings',
      'relist_stale_listings',
      'drop_listing_prices',
      'bump_listings',
      'share_listings_to_party',
      'follow_back_followers',
      'like_back_likers',
    ]);
    for (const name of names) expect(listingsTools.map((t) => t.name)).toContain(name);
    // OpenAI's review (2026-12-27) refuses a tool that runs operations which are not each a tool of their own.
    expect(listingsTools.map((t) => t.name)).not.toContain('run_listing_automation');
    for (const t of listingsAutomation) expect(Object.keys(t.inputSchema.properties)).not.toContain('verb');
  });

  it('previews without the flag in the body, and runs with the idempotency key', async () => {
    calls.length = 0;
    const body = { verb: 'price_drop', listingIds: ['l1'], params: { percent: 10 } };
    await tool('drop_listing_prices').handler({ listingIds: ['l1'], percent: 10, preview: true });
    await tool('drop_listing_prices').handler({ listingIds: ['l1'], percent: 10, idempotencyKey: 'k1' });
    expect(calls).toEqual([
      { path: '/v1/listings/bulk-automation/preview', arg: body, key: undefined },
      { path: '/v1/listings/bulk-automation', arg: body, key: 'k1' },
    ]);
  });

  it('sends each tool its own verb, its settings as params, and filters beside them', async () => {
    calls.length = 0;
    await tool('share_listings').handler({ listingIds: ['l1'], platforms: ['poshmark'] });
    await tool('send_offers_to_likers').handler({ listingIds: ['l1'], percent: 15, filters: { noSaleDays: 30 } });
    await tool('like_back_likers').handler({ listingIds: ['l1'] });
    expect(calls.map((c) => c.arg)).toEqual([
      { verb: 'share', listingIds: ['l1'], params: { platforms: ['poshmark'] } },
      { verb: 'offer_likers', listingIds: ['l1'], params: { percent: 15 }, filters: { noSaleDays: 30 } },
      { verb: 'like_back', listingIds: ['l1'] },
    ]);
  });
});
