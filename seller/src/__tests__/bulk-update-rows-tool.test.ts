/**
 * bulk_update_listing_rows: the rows variant of POST /v1/listings/bulk-update (each listing its own ops).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingsBulk } = await import('../tools/listings/bulk.js');
const tool = listingsBulk.find((t) => t.name === 'bulk_update_listing_rows');

beforeEach(() => {
  calls.length = 0;
});

describe('bulk_update_listing_rows', () => {
  it('is registered against the bulk-update operation and requires rows', () => {
    expect(tool?.operation).toBe('createListingBulkUpdate');
    expect(tool?.inputSchema.required).toEqual(['rows']);
  });

  it('posts { rows } and passes the idempotency key on its own', async () => {
    const rows = [{ id: '00000000-0000-4000-8000-000000000001', fields: { price: { action: 'set', value: 24 } } }];
    await tool!.handler({ rows, idempotencyKey: 'k1' });
    expect(calls).toEqual([{ path: '/v1/listings/bulk-update', body: { rows }, key: 'k1' }]);
  });
});
