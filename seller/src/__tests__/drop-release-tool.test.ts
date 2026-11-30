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
const tool = brandingTools.find((t) => t.name === 'retry_branding_drop_release')!;

beforeEach(() => {
  calls.length = 0;
});

describe('retry_branding_drop_release (drop everywhere)', () => {
  it("posts the retry for one marketplace, the key as the header and never in the body", async () => {
    await tool.handler({ id: 'd1', platform: 'ebay', idempotencyKey: 'k1' });
    expect(calls).toEqual([{ path: '/v1/branding/drops/d1/releases/ebay/retry', body: {}, key: 'k1' }]);
  });

  it('requires the drop and the marketplace', () => {
    expect((tool.inputSchema as { required: string[] }).required).toEqual(['id', 'platform']);
  });

  it('the drop config description names the release block', () => {
    const create = brandingTools.find((t) => t.name === 'create_branding_drop')!;
    expect(JSON.stringify(create.inputSchema)).toContain('crosslyLeadMinutes');
  });
});
