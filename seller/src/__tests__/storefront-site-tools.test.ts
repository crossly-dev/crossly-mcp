import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => { calls.push({ verb: 'GET', path }); return {}; }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'POST', path, body, key }); return {}; }),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'PUT', path, body, key }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { storefrontSiteTools } = await import('../tools/storefront-site.js');
const tool = (name: string) => storefrontSiteTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('store website + shop profile tools', () => {
  it('hit the documented /v1 routes', async () => {
    const design = { version: 1 };
    await tool('get_store_website').handler({});
    await tool('save_store_website_draft').handler({ design, idempotencyKey: 'k1' });
    await tool('publish_store_website').handler({ label: 'Spring' });
    await tool('list_store_website_versions').handler({});
    await tool('restore_store_website_version').handler({ id: 'v 1' });
    await tool('set_store_website_enabled').handler({ enabled: true });
    await tool('apply_store_website_starter').handler({ starterId: 'vintage' });
    await tool('preview_store_website').handler({ design });
    await tool('resolve_listing_source').handler({ source: { mode: 'all', sort: 'newest', limit: 8 } });
    await tool('suggest_store_website_sections').handler({});
    await tool('get_store_merch').handler({});
    await tool('get_shop_profile').handler({});
    await tool('update_shop_profile').handler({ profile: { version: 1 } });
    await tool('suggest_shop_profile_shelves').handler({});
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/storefront/site',
      'PUT /v1/storefront/site/draft',
      'POST /v1/storefront/site/publish',
      'GET /v1/storefront/site/versions',
      'POST /v1/storefront/site/versions/v%201/restore',
      'PUT /v1/storefront/site/enabled',
      'POST /v1/storefront/site/starter',
      'POST /v1/storefront/site/preview',
      'POST /v1/storefront/site/resolve',
      'POST /v1/storefront/site/suggest',
      'GET /v1/storefront/merch',
      'GET /v1/storefront/profile',
      'PUT /v1/storefront/profile',
      'POST /v1/storefront/profile/suggest-shelves',
    ]);
    expect(calls[1]).toMatchObject({ body: { design }, key: 'k1' });
    expect(calls[2]).toMatchObject({ body: { label: 'Spring' } });
    expect(calls[7]).toMatchObject({ body: { design, pageSlug: '' } });
  });
});
