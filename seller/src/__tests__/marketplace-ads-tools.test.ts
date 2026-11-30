/**
 * Marketplace ads hub tools: routed to /v1/marketplace-ads/*; enrol sends empty add/remove lists by default, rule
 * saves pick create vs patch by `id` (a patch never sends the platform), and rule calls carry the store header
 * (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown; key?: string; store?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ verb: 'GET', path, query: rest, store: storefrontId as string | undefined });
    return {};
  }),
  storeSend: vi.fn(async (method: string, path: string, args?: Record<string, unknown>, key?: string) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ verb: method, path, body: rest, key, store: storefrontId as string | undefined });
    return {};
  }),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'store' } },
}));

const { marketplaceAdsTools } = await import('../tools/marketplace-ads.js');
const tool = (name: string) => marketplaceAdsTools.find((t) => t.name === name)!;

describe('marketplace ads hub tools', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('lists campaigns and reads one campaign or its listings', async () => {
    await tool('marketplace_ads_list').handler({ platform: 'ebay', refresh: true, page: 2 });
    await tool('marketplace_ads_campaign').handler({ platform: 'ebay', campaignId: 'c 1' });
    await tool('marketplace_ads_campaign').handler({ platform: 'ebay', campaignId: 'c1', listings: true, page: 3 });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/marketplace-ads',
      'GET /v1/marketplace-ads/ebay/campaigns/c%201',
      'GET /v1/marketplace-ads/ebay/campaigns/c1/listings',
    ]);
    expect(calls[0]!.query).toEqual({ platform: 'ebay', page: 2, refresh: 'true' });
    expect(calls[2]!.query).toEqual({ page: 3 });
  });

  it('enrols with a dry run by passing the flags through', async () => {
    await tool('marketplace_ads_enrol').handler({ platform: 'ebay', campaignId: 'c1', add: ['p1'], dryRun: true, ratePct: 6 });
    expect(calls[0]).toMatchObject({ verb: 'POST', path: '/v1/marketplace-ads/ebay/campaigns/c1/enrol', body: { add: ['p1'], remove: [], dryRun: true, ratePct: 6 } });
  });

  it('saves, runs and deletes rules in the named store', async () => {
    await tool('save_marketplace_ad_rule').handler({ name: 'R', platform: 'ebay', campaignId: 'c1', storefrontId: 's1', idempotencyKey: 'k' });
    await tool('save_marketplace_ad_rule').handler({ id: 'r1', platform: 'ebay', enabled: false });
    await tool('run_marketplace_ad_rule').handler({ id: 'r1', dryRun: true });
    await tool('delete_marketplace_ad_rule').handler({ id: 'r1', storefrontId: 's1' });
    await tool('list_marketplace_ad_rules').handler({ storefrontId: 's1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'POST /v1/marketplace-ads/rules',
      'PATCH /v1/marketplace-ads/rules/r1',
      'POST /v1/marketplace-ads/rules/r1/run',
      'DELETE /v1/marketplace-ads/rules/r1',
      'GET /v1/marketplace-ads/rules',
    ]);
    expect(calls[0]).toMatchObject({ key: 'k', store: 's1', body: { name: 'R', platform: 'ebay', campaignId: 'c1' } });
    expect(calls[1]!.body).toEqual({ enabled: false });
    expect(calls[2]!.body).toEqual({ dryRun: true });
    expect(calls[3]!.store).toBe('s1');
    expect(calls[4]!.store).toBe('s1');
  });
});
