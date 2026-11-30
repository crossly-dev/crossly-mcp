/** The listing issue tools map onto the /v1 listing issues routes. */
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

const { listingIssuesTools } = await import('../tools/listing-issues.js');
const tool = (name: string) => listingIssuesTools.find((t) => t.name === name)!;

const KEY = 'price_drift.11111111-1111-4111-8111-111111111111.22222222-2222-4222-8222-222222222222';

describe('listing issue tools', () => {
  it('lists with only the filters given', async () => {
    calls.length = 0;
    await tool('get_listing_issues').handler({});
    await tool('get_listing_issues').handler({ type: 'qty_mismatch', limit: 5, page: 2 });
    expect(calls[0]).toEqual({ m: 'GET', path: '/v1/listings/issues', arg: undefined });
    expect(calls[1]).toEqual({ m: 'GET', path: '/v1/listings/issues', arg: { type: 'qty_mismatch', limit: '5', page: '2' } });
  });

  it('fixes and dismisses one issue by key, with the idempotency key', async () => {
    calls.length = 0;
    await tool('fix_listing_issue').handler({ key: KEY, idempotencyKey: 'k' });
    await tool('dismiss_listing_issue').handler({ key: KEY, days: 30 });
    expect(calls[0]).toEqual({ m: 'POST', path: `/v1/listings/issues/${KEY}/fix`, arg: {}, key: 'k' });
    expect(calls[1]).toMatchObject({ m: 'POST', path: `/v1/listings/issues/${KEY}/dismiss`, arg: { days: 30 } });
  });
});
