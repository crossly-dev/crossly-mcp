/** parse_listings_query: routed to POST /v1/listings/search/parse, the idempotency key split off the body. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; body?: unknown; key?: unknown }>);
vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body?: unknown, key?: unknown) => {
    calls.push({ path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
}));

const { listingsTools } = await import('../tools/listings.js');
const tool = listingsTools.find((t) => t.name === 'parse_listings_query')!;

describe('parse_listings_query', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('is registered with q required', () => {
    expect(tool).toBeDefined();
    expect(tool.inputSchema.required).toEqual(['q']);
  });

  it('posts the sentence', async () => {
    await tool.handler({ q: 'sold nike over 50 this month', idempotencyKey: 'k1' });
    expect(calls).toEqual([{ path: '/v1/listings/search/parse', body: { q: 'sold nike over 50 this month' }, key: 'k1' }]);
  });
});
