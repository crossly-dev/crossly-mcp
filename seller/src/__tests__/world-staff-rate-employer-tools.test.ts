/** R-worlds-98: the rate_world_employer tool posts to the literal v1 route with the three scores. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; body?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ path, body }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldStaffTools } = await import('../tools/world-staff.js');

describe('rate_world_employer', () => {
  it('is registered and needs the three scores', () => {
    const t = worldStaffTools.find((x) => x.name === 'rate_world_employer');
    expect(t).toBeTruthy();
    expect((t!.inputSchema as { required: string[] }).required).toEqual(['id', 'paidOnTime', 'accurate', 'conduct']);
  });

  it('posts to /v1/world/work/assignments/:id/rate-employer', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    await worldStaffTools.find((x) => x.name === 'rate_world_employer')!.handler({ id, paidOnTime: 5, accurate: 4, conduct: 3 });
    expect(calls).toEqual([{ path: `/v1/world/work/assignments/${id}/rate-employer`, body: { paidOnTime: 5, accurate: 4, conduct: 3, comment: null } }]);
  });
});
