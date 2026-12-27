import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => { calls.push({ verb: 'GET', path }); return {}; }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'POST', path, body, key }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { takeOverTools } = await import('../tools/take-over.js');
const tool = (name: string) => takeOverTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('take over / reclone tools', () => {
  it('reclone states its consequences and requires consent', () => {
    const t = tool('reclone_listing');
    expect(t.description).toMatch(/watchers/);
    expect(t.description).toMatch(/item number changes/);
    expect(t.inputSchema.required).toContain('consent');
  });

  it('hit the documented routes', async () => {
    await tool('take_over_listing').handler({ listingId: 'l1', platform: 'ebay', mode: 'full', idempotencyKey: 'k' });
    await tool('take_over_order').handler({ orderId: 'o1', confirm: true });
    await tool('reclone_listing').handler({ listingId: 'l1', platform: 'ebay', consent: true });
    await tool('get_listing_reclone_status').handler({ listingId: 'l1', platform: 'ebay' });
    await tool('reclone_seller_ended').handler({ listingId: 'l1', platform: 'ebay' });
    await tool('cancel_reclone').handler({ listingId: 'l1', platform: 'ebay' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'POST /v1/listings/l1/platforms/ebay/take-over',
      'POST /v1/orders/o1/take-over',
      'POST /v1/listings/l1/platforms/ebay/reclone',
      'GET /v1/listings/l1/platforms/ebay/reclone',
      'POST /v1/listings/l1/platforms/ebay/reclone/seller-ended',
      'POST /v1/listings/l1/platforms/ebay/reclone/cancel',
    ]);
    expect(calls[0]).toMatchObject({ body: { mode: 'full' }, key: 'k' });
  });
});
