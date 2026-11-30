import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => { calls.push({ verb: 'GET', path }); return {}; }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'POST', path, body, key }); return {}; }),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'PUT', path, body, key }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async (path: string) => { calls.push({ verb: 'DELETE', path }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { storefrontSiteTools } = await import('../tools/storefront-site.js');
const tool = (name: string) => storefrontSiteTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('store website Journal tools (site-blog-pages)', () => {
  it('hit the documented /v1 routes', async () => {
    const content = { title: 'Spring haul', excerpt: '', coverImageUrl: null, tags: [], seo: null, sections: [] };
    await tool('list_store_journal_posts').handler({});
    await tool('create_store_journal_post').handler({ content, idempotencyKey: 'k1' });
    await tool('get_store_journal_post').handler({ id: 'p 1' });
    await tool('update_store_journal_post').handler({ id: 'p1', slug: 'spring-haul', content });
    await tool('publish_store_journal_post').handler({ id: 'p1' });
    await tool('unpublish_store_journal_post').handler({ id: 'p1' });
    await tool('delete_store_journal_post').handler({ id: 'p1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/storefront/site/posts',
      'POST /v1/storefront/site/posts',
      'GET /v1/storefront/site/posts/p%201',
      'PUT /v1/storefront/site/posts/p1',
      'POST /v1/storefront/site/posts/p1/publish',
      'POST /v1/storefront/site/posts/p1/unpublish',
      'DELETE /v1/storefront/site/posts/p1',
    ]);
    expect(calls[1]).toMatchObject({ body: { content }, key: 'k1' });
    expect(calls[3]).toMatchObject({ body: { slug: 'spring-haul', content } });
  });

  it('lists the journal section kind for the website draft', () => {
    expect(tool('save_store_website_draft').description).toContain('journal');
  });
});
