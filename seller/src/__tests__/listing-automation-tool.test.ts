/** run_listing_automation maps onto /v1/listings/bulk-automation, or its /preview with `preview: true`. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ path, arg: body, key });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingsAutomation } = await import('../tools/listings/automation.js');
const { listingsTools } = await import('../tools/listings.js');
const tool = listingsAutomation.find((t) => t.name === 'run_listing_automation')!;

describe('run_listing_automation', () => {
  it('is registered with the listings tools', () => {
    expect(listingsTools.map((t) => t.name)).toContain('run_listing_automation');
  });

  it('previews without the flag in the body, and runs with the idempotency key', async () => {
    calls.length = 0;
    const args = { verb: 'price_drop', listingIds: ['l1'], params: { percent: 10 } };
    await tool.handler({ ...args, preview: true });
    await tool.handler({ ...args, idempotencyKey: 'k1' });
    expect(calls).toEqual([
      { path: '/v1/listings/bulk-automation/preview', arg: args, key: undefined },
      { path: '/v1/listings/bulk-automation', arg: args, key: 'k1' },
    ]);
  });
});
