/** The store review tools map onto /v1/storefront/reviews…, store-scoped. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  storeGet: vi.fn(async (path: string, args?: unknown) => { calls.push({ m: 'GET', path, arg: args }); return {}; }),
  storeSend: vi.fn(async (m: string, path: string, args?: unknown) => { calls.push({ m, path, arg: args }); return {}; }),
}));

const { storeReviewTools } = await import('../tools/store-reviews.js');
const tool = (name: string) => storeReviewTools.find((t) => t.name === name)!;

describe('store review tools', () => {
  it('has the six tools, uniquely named, every argument described', () => {
    const names = storeReviewTools.map((t) => t.name);
    expect(names).toEqual(['reviews_list', 'reviews_summary', 'reviews_reply', 'reviews_set_flags', 'reviews_import', 'reviews_suggest_reply']);
    for (const t of storeReviewTools) {
      const props = (t.inputSchema as { properties: Record<string, { description?: string }> }).properties;
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('calls the v1 routes with the id in the path and the rest as the body', async () => {
    calls.length = 0;
    await tool('reviews_list').handler({ source: 'ebay', reply: 'needs', storefrontId: 's1' });
    await tool('reviews_summary').handler({});
    await tool('reviews_reply').handler({ id: 'r 1', body: 'Thank you!' });
    await tool('reviews_set_flags').handler({ id: 'r1', hidden: true });
    await tool('reviews_import').handler({ platform: 'etsy' });
    await tool('reviews_suggest_reply').handler({ id: 'r1', tone: 'friendly' });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/storefront/reviews', arg: { source: 'ebay', reply: 'needs', storefrontId: 's1' } },
      { m: 'GET', path: '/v1/storefront/reviews/summary', arg: {} },
      { m: 'POST', path: '/v1/storefront/reviews/r%201/reply', arg: { body: 'Thank you!' } },
      { m: 'PATCH', path: '/v1/storefront/reviews/r1', arg: { hidden: true } },
      { m: 'POST', path: '/v1/storefront/reviews/import', arg: { platform: 'etsy' } },
      { m: 'POST', path: '/v1/storefront/reviews/r1/suggest-reply', arg: { tone: 'friendly' } },
    ]);
  });
});
