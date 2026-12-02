/** The proposal tools map onto /v1/listings/proposals; update_listing and bulk_update_listing_rows can stage instead. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'PATCH', path, arg: body, key });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingProposalsTools } = await import('../tools/listing-proposals.js');
const { listingsBulk } = await import('../tools/listings/bulk.js');
const { listingsCore, stagedListingChanges } = await import('../tools/listings/core.js');
const tool = (name: string) => listingProposalsTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('listing proposal tools', () => {
  it('proposes, reads, applies, rejects and regenerates', async () => {
    const items = [{ listingId: 'l1', field: 'title', after: 'New' }];
    await tool('propose_listing_changes').handler({ items, idempotencyKey: 'k1' });
    await tool('list_listing_proposals').handler({ status: 'open', limit: 5 });
    await tool('list_listing_proposals').handler({});
    await tool('get_listing_proposal').handler({ proposalId: 'p 1' });
    await tool('apply_listing_proposal').handler({ proposalId: 'p1', all: true, idempotencyKey: 'k2' });
    await tool('reject_listing_proposal').handler({ proposalId: 'p1', itemIds: ['i1'] });
    await tool('regenerate_listing_proposal').handler({ proposalId: 'p1', instructions: 'Shorter' });
    expect(calls).toEqual([
      { m: 'POST', path: '/v1/listings/proposals', arg: { items }, key: 'k1' },
      { m: 'GET', path: '/v1/listings/proposals', arg: { status: 'open', limit: '5' } },
      { m: 'GET', path: '/v1/listings/proposals', arg: undefined },
      { m: 'GET', path: '/v1/listings/proposals/p%201', arg: undefined },
      { m: 'POST', path: '/v1/listings/proposals/p1/apply', arg: { all: true }, key: 'k2' },
      { m: 'POST', path: '/v1/listings/proposals/p1/reject', arg: { itemIds: ['i1'] }, key: undefined },
      { m: 'POST', path: '/v1/listings/proposals/p1/regenerate', arg: { instructions: 'Shorter' }, key: undefined },
    ]);
  });

  it('stages bulk_update_listing_rows with stage: true', async () => {
    const rows = [{ id: 'l1', fields: { title: { action: 'set', value: 'x' } } }];
    await listingsBulk.find((t) => t.name === 'bulk_update_listing_rows')!.handler({ rows, stage: true });
    expect(calls).toEqual([{ m: 'POST', path: '/v1/listings/proposals', arg: { rows }, key: undefined }]);
  });

  it('stages update_listing with stage: true', async () => {
    const update = listingsCore.find((t) => t.name === 'update_listing')!;
    await update.handler({ id: 'l1', changes: { price: 20, color: ['Red'] }, stage: true });
    expect(calls).toEqual([
      {
        m: 'POST',
        path: '/v1/listings/proposals',
        arg: {
          items: [
            { listingId: 'l1', field: 'price', after: 20 },
            { listingId: 'l1', field: 'colors', after: ['Red'] },
          ],
        },
        key: undefined,
      },
    ]);
    expect(() => stagedListingChanges('l1', { changes: { images: [] } })).toThrow(/cannot be staged/);
  });
});
