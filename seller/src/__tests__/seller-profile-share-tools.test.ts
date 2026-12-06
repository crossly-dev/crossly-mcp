/**
 * The profile sharing tools (spec PF3) read the literal v1 paths, encode the handle, and default the insights
 * period to 30 days.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { sellerProfileShareTools } = await import('../tools/seller-profile-share.js');
const tool = (name: string) => sellerProfileShareTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('seller profile share tools', () => {
  it('list_profile_share_targets -> GET /v1/sellers/:handle/share-targets', async () => {
    await tool('list_profile_share_targets').handler({ handle: 'kicks by/jo' });
    expect(calls[0]).toEqual({ verb: 'GET', path: '/v1/sellers/kicks%20by%2Fjo/share-targets' });
  });

  it('get_profile_share_insights -> GET /v1/profile/insights/:timeframe (30d by default)', async () => {
    await tool('get_profile_share_insights').handler({});
    await tool('get_profile_share_insights').handler({ timeframe: '12mo' });
    expect(calls.map((c) => c.path)).toEqual(['/v1/profile/insights/30d', '/v1/profile/insights/12mo']);
  });

  it('are read-only', () => {
    for (const t of sellerProfileShareTools) expect(t.name).toMatch(/^(list|get)_/);
  });
});
