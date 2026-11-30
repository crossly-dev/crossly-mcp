import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingsDuplicate } = await import('../tools/listings/duplicate.js');
const { listingsTools } = await import('../tools/listings.js');
const tool = (name: string) => listingsDuplicate.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('duplicate listing tools', () => {
  it('are part of the listings tools', () => {
    const names = listingsTools.map((t) => t.name);
    expect(names).toContain('duplicate_listing');
    expect(names).toContain('bulk_duplicate_listings');
  });

  it('duplicate_listing posts the options as the body, the id in the path and the key aside', async () => {
    await tool('duplicate_listing').handler({ listingId: 'l 1', count: 2, keepPhotos: false, idempotencyKey: 'k' });
    expect(calls).toEqual([{ verb: 'POST', path: '/v1/listings/l%201/duplicate', body: { count: 2, keepPhotos: false }, key: 'k' }]);
  });

  it('bulk_duplicate_listings posts the selection', async () => {
    await tool('bulk_duplicate_listings').handler({ ids: ['a', 'b'], inventory: 'same' });
    expect(calls).toEqual([{ verb: 'POST', path: '/v1/listings/bulk-duplicate', body: { ids: ['a', 'b'], inventory: 'same' }, key: undefined }]);
  });

  it('caps what the routes cap', () => {
    const one = tool('duplicate_listing').inputSchema.properties as Record<string, { maximum?: number }>;
    const many = tool('bulk_duplicate_listings').inputSchema.properties as Record<string, { maxItems?: number }>;
    expect(one.count?.maximum).toBe(50);
    expect(many.ids?.maxItems).toBe(100);
    expect(tool('duplicate_listing').inputSchema.required).toEqual(['listingId']);
  });
});
