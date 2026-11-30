/**
 * Analytics tools (docs/ANALYTICS-API.md §9): every overhaul page and experiment verb routes to its /v1 path, list
 * filters go up as one comma-separated value, and the rolling-window tools are still there
 * (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; query?: unknown; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PATCH', path, body, key });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PUT', path, body, key });
    return {};
  }),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ verb: 'DELETE', path, key });
    return {};
  }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'store' } },
}));

const { analyticsTools } = await import('../tools/analytics.js');
const tool = (name: string) => {
  const t = analyticsTools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};

beforeEach(() => {
  calls.length = 0;
});

describe('analytics tools', () => {
  it('include every overhaul page and experiment tool, plus the rolling-window ones', () => {
    const names = analyticsTools.map((t) => t.name);
    for (const n of [
      'get_analytics_overview',
      'list_item_performance',
      'get_item_analytics',
      'compare_listings',
      'compare_marketplaces',
      'get_marketplace_analytics',
      'get_niche_analytics',
      'get_niche_detail',
      'get_inventory_analytics',
      'analytics_offers',
      'list_experiments',
      'get_experiment',
      'create_experiment',
      'update_experiment',
      'stop_experiment',
      'declare_experiment_winner',
      'delete_experiment',
      'get_analytics_summary',
      'get_analytics_by_platform',
      'get_analytics_timeseries',
      'get_insights_by_platform',
    ]) {
      expect(names).toContain(n);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it('page tools hit their /v1 routes', async () => {
    await tool('get_analytics_overview').handler({ range: '90d' });
    await tool('list_item_performance').handler({ status: 'unsold' });
    await tool('get_item_analytics').handler({ listingId: 'L 1' });
    await tool('compare_listings').handler({ ids: ['L1', 'L2'] });
    await tool('compare_marketplaces').handler({});
    await tool('get_marketplace_analytics').handler({ platform: 'ebay' });
    await tool('get_niche_analytics').handler({ dim: 'brand' });
    await tool('get_niche_detail').handler({ dim: 'brand', key: "Levi's" });
    await tool('get_inventory_analytics').handler({ maturity: 60 });
    await tool('analytics_offers').handler({ platform: 'ebay', range: '90d' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/analytics/overview',
      'GET /v1/analytics/performance',
      'GET /v1/analytics/items/L%201',
      'GET /v1/analytics/compare',
      'GET /v1/analytics/marketplaces',
      'GET /v1/analytics/marketplaces/ebay',
      'GET /v1/analytics/segments',
      `GET /v1/analytics/segments/brand/${encodeURIComponent("Levi's")}`,
      'GET /v1/analytics/inventory',
      'GET /v1/analytics/offers',
    ]);
    expect(calls[9]!.query).toEqual({ range: '90d', platform: 'ebay' });
  });

  it('list filters are sent as one comma-separated value; empties are dropped', async () => {
    await tool('get_analytics_overview').handler({ platforms: ['ebay', 'poshmark'], labels: [], brand: '', tz: 'America/Chicago' });
    await tool('compare_marketplaces').handler({ vs: ['ebay', 'mercari'], sort: 'takeRate' });
    expect(calls[0]!.query).toEqual({ platforms: 'ebay,poshmark', tz: 'America/Chicago' });
    expect(calls[1]!.query).toEqual({ vs: 'ebay,mercari', sort: 'takeRate' });
  });

  it('experiment writes route with their idempotency key', async () => {
    await tool('list_experiments').handler({ status: 'running' });
    await tool('get_experiment').handler({ id: 'e1' });
    await tool('create_experiment').handler({
      name: 'Cover',
      kind: 'split',
      field: 'photos',
      primaryMetric: 'favorite_rate',
      arms: [{ platformListingId: 'p1' }, { platformListingId: 'p2' }],
      idempotencyKey: 'c1',
    });
    await tool('update_experiment').handler({ id: 'e1', notes: 'x', idempotencyKey: 'u1' });
    await tool('stop_experiment').handler({ id: 'e1', idempotencyKey: 's1' });
    await tool('declare_experiment_winner').handler({ id: 'e1', conclusion: 'winner', winnerArmId: 'a2', idempotencyKey: 'd1' });
    await tool('delete_experiment').handler({ id: 'e1', idempotencyKey: 'x1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/analytics/experiments',
      'GET /v1/analytics/experiments/e1',
      'POST /v1/analytics/experiments',
      'PATCH /v1/analytics/experiments/e1',
      'POST /v1/analytics/experiments/e1/stop',
      'POST /v1/analytics/experiments/e1/declare',
      'DELETE /v1/analytics/experiments/e1',
    ]);
    expect(calls.slice(2).map((c) => c.key)).toEqual(['c1', 'u1', 's1', 'd1', 'x1']);
    expect(calls[2]!.body).not.toHaveProperty('idempotencyKey');
  });

  it('rolling-window tools keep their routes', async () => {
    await tool('get_analytics_summary').handler({ days: 7 });
    await tool('get_analytics_by_platform').handler({});
    await tool('get_analytics_timeseries').handler({});
    await tool('get_insights_by_platform').handler({});
    expect(calls.map((c) => c.path)).toEqual([
      '/v1/analytics/summary',
      '/v1/analytics/by-platform',
      '/v1/analytics/timeseries',
      '/v1/insights/by-platform',
    ]);
  });

  it('rolling-window tools pass the seller time zone through', async () => {
    await tool('get_analytics_summary').handler({ days: 7, tz: 'America/New_York' });
    await tool('get_insights_by_platform').handler({ tz: 'America/New_York' });
    expect(calls.map((c) => c.query)).toEqual([{ days: 7, tz: 'America/New_York' }, { tz: 'America/New_York' }]);
  });

  it('sort args are closed to the keys the routes accept', () => {
    const sortOf = (name: string) =>
      (tool(name).inputSchema as { properties: Record<string, { enum?: string[] }> }).properties.sort!.enum;
    expect(sortOf('compare_marketplaces')).toEqual(expect.arrayContaining(['takeRate', 'platform', 'activeListings', 'staleListings']));
    expect(sortOf('compare_marketplaces')).not.toContain('views');
    // The service's SEGMENT_SORT_KEYS: marginRate with margin kept as an alias, plus label and share.
    expect(sortOf('get_niche_analytics')).toEqual(expect.arrayContaining(['marginRate', 'margin', 'label', 'share']));
    expect(sortOf('get_niche_analytics')).not.toContain('views');
  });
});

describe('list_mileage', () => {
  it('forwards the inclusive from/to range with year and paging, as /v1/mileage takes it', async () => {
    const { taxTools } = await import('../tools/tax.js');
    const t = taxTools.find((x) => x.name === 'list_mileage')!;
    expect(Object.keys((t.inputSchema as { properties: Record<string, unknown> }).properties)).toEqual(
      expect.arrayContaining(['year', 'from', 'to', 'page', 'limit']),
    );
    await t.handler({ year: 2026, from: '2026-07-01', to: '2026-09-30', page: 2 });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/mileage', query: { year: 2026, from: '2026-07-01', to: '2026-09-30', page: 2, limit: undefined } },
    ]);
  });
});

describe('analytics_automation_impact', () => {
  it('reads the per-workflow list, or one workflow with its series', async () => {
    await tool('analytics_automation_impact').handler({});
    await tool('analytics_automation_impact').handler({ days: 90 });
    await tool('analytics_automation_impact').handler({ workflowId: 'w 1', days: 7 });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/analytics/automation', query: { days: undefined } },
      { verb: 'GET', path: '/v1/analytics/automation', query: { days: 90 } },
      { verb: 'GET', path: '/v1/analytics/automation/w%201', query: { days: 7 } },
    ]);
  });
});

describe('seller benchmarks', () => {
  it('reads /v1/analytics/benchmarks and PUTs the sharing toggle with its idempotency key', async () => {
    await tool('get_seller_benchmarks').handler({});
    await tool('set_benchmark_sharing').handler({ sharing: false, idempotencyKey: 'k1' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/analytics/benchmarks', query: undefined },
      { verb: 'PUT', path: '/v1/analytics/benchmarks/sharing', body: { sharing: false }, key: 'k1' },
    ]);
  });
});
