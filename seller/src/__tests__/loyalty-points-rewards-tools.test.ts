import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => (calls.push({ verb: 'GET', path }), {})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => (calls.push({ verb: 'POST', path, body, key }), {})),
  apiPut: vi.fn(async (path: string, body: unknown) => (calls.push({ verb: 'PUT', path, body }), {})),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async (path: string) => (calls.push({ verb: 'DELETE', path }), {})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { loyaltyPointsRewardsTools } = await import('../tools/loyalty-points-rewards.js');
const tool = (name: string) => loyaltyPointsRewardsTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('loyalty points and rewards tools (E2/E3)', () => {
  it('grant_loyalty_points sends the idempotency key as the header, never in the body', async () => {
    await tool('grant_loyalty_points').handler({ id: 'm1', points: 50, idempotency: 'k1' });
    expect(calls[0]).toEqual({ verb: 'POST', path: '/v1/loyalty/program/members/m1/points', body: { points: 50 }, key: 'k1' });
  });

  it('save_loyalty_reward puts the reward under its id', async () => {
    await tool('save_loyalty_reward').handler({ rewardId: 'ten-off', perk: { id: 'p', type: 'percent_off', percentBps: 1000 }, pointsCost: 500 });
    expect(calls[0]).toEqual({ verb: 'PUT', path: '/v1/loyalty/rewards/ten-off', body: { perk: { id: 'p', type: 'percent_off', percentBps: 1000 }, pointsCost: 500 } });
  });

  it('reads and deletes over the v1 paths', async () => {
    await tool('list_loyalty_rewards').handler({});
    await tool('list_loyalty_member_points').handler({ id: 'm1' });
    await tool('delete_loyalty_reward').handler({ rewardId: 'ten-off' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual(['GET /v1/loyalty/rewards', 'GET /v1/loyalty/program/members/m1/points', 'DELETE /v1/loyalty/rewards/ten-off']);
  });
});
