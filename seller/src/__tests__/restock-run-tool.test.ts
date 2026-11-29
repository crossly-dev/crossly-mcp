import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => (calls.push({ path }), {})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => (calls.push({ path, body, key }), {})),
  apiPut: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { brandingTools } = await import('../tools/branding.js');
const tool = brandingTools.find((t) => t.name === 'start_restock_run')!;

beforeEach(() => {
  calls.length = 0;
});

describe('start_restock_run (E5)', () => {
  it('posts the run to the drop, the key as the header and never in the body', async () => {
    await tool.handler({ id: 'd1', tiers: [{ minQty: 10, priceCents: 2000 }], priorityHours: 12, idempotencyKey: 'k1' });
    expect(calls).toEqual([{ path: '/v1/branding/drops/d1/restock-run', body: { tiers: [{ minQty: 10, priceCents: 2000 }], priorityHours: 12 }, key: 'k1' }]);
  });

  it('requires the drop and its tiers', () => {
    expect((tool.inputSchema as { required: string[] }).required).toEqual(['id', 'tiers']);
  });
});

describe('get_share_image (E4)', () => {
  it('reads the share card of one of yours', async () => {
    await brandingTools.find((t) => t.name === 'get_share_image')!.handler({ kind: 'events', ref: 'spring launch' });
    expect(calls).toEqual([{ path: '/v1/share-images/events/spring%20launch' }]);
  });
});
