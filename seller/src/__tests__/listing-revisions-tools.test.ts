/** The listing revision tools map onto the /v1 revision + change set routes. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingRevisionsTools } = await import('../tools/listing-revisions.js');
const tool = (name: string) => listingRevisionsTools.find((t) => t.name === name)!;

describe('listing revision tools', () => {
  it('reads a listing history and the change sets with only the filters given', async () => {
    calls.length = 0;
    await tool('list_listing_revisions').handler({ listingId: 'l 1' });
    await tool('list_listing_revisions').handler({ listingId: 'l1', limit: 5, before: 'c' });
    await tool('list_listing_change_sets').handler({});
    await tool('list_listing_change_sets').handler({ source: 'bulk_edit' });
    await tool('get_listing_change_set').handler({ changeSetId: 'cs1' });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/listings/l%201/revisions', arg: undefined },
      { m: 'GET', path: '/v1/listings/l1/revisions', arg: { before: 'c', limit: '5' } },
      { m: 'GET', path: '/v1/listings/change-sets', arg: undefined },
      { m: 'GET', path: '/v1/listings/change-sets', arg: { source: 'bulk_edit' } },
      { m: 'GET', path: '/v1/listings/change-sets/cs1', arg: undefined },
    ]);
  });

  it('reverts and restores with the idempotency key', async () => {
    calls.length = 0;
    await tool('revert_listing_change_set').handler({ changeSetId: 'cs1', idempotencyKey: 'k1' });
    await tool('restore_listing_revision').handler({ listingId: 'l1', revisionId: 'r1', idempotencyKey: 'k2' });
    expect(calls).toEqual([
      { m: 'POST', path: '/v1/listings/change-sets/cs1/revert', arg: {}, key: 'k1' },
      { m: 'POST', path: '/v1/listings/l1/revisions/r1/restore', arg: {}, key: 'k2' },
    ]);
  });
});
