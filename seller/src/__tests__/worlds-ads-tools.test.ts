/**
 * In-game ads tools (roadmap N3): hitting the v1 paths (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldsAdsTools } = await import('../tools/worlds-ads.js');
const tool = (n: string) => worldsAdsTools.find((t) => t.name === n)!;
const EXP = '11111111-2222-4333-8444-555555555555';

describe('worlds ads tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('are the four tools', () => {
    expect(worldsAdsTools).toHaveLength(4);
  });

  it('hit the v1 paths', async () => {
    await tool('get_worlds_experience_ads').handler({ experienceId: EXP, slots: 2 });
    await tool('get_worlds_ad_settings').handler({ experienceId: EXP });
    await tool('set_worlds_ad_settings').handler({ experienceId: EXP, enabled: true });
    await tool('get_worlds_ads_report').handler({ experienceId: EXP, days: 7 });
    expect(calls).toEqual([
      { verb: 'GET', path: `/v1/worlds/experiences/${EXP}/ads`, arg: { slots: 2 } },
      { verb: 'GET', path: `/v1/worlds/experiences/${EXP}/ad-settings`, arg: {} },
      { verb: 'PUT', path: `/v1/worlds/experiences/${EXP}/ad-settings`, arg: { enabled: true } },
      { verb: 'GET', path: `/v1/worlds/experiences/${EXP}/ads/report`, arg: { days: 7 } },
    ]);
  });
});
