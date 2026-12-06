/**
 * Mature, parental-control, rating and transparency tools: registered once,
 * hitting the v1 paths, and the PIN travelling inside the body (never a path).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, arg: body }); return {}; }),
  apiPatch: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PATCH', path, arg: body }); return {}; }),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async (path: string) => { calls.push({ verb: 'DELETE', path }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldsGuardiansTools } = await import('../tools/worlds-guardians.js');
const run = (n: string, args: Record<string, unknown> = {}) => worldsGuardiansTools.find((t) => t.name === n)!.handler(args);

describe('worlds guardians tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('hit the v1 routes', async () => {
    await run('get_worlds_mature_status');
    await run('set_worlds_show_mature', { showMature: true });
    await run('start_worlds_mature_verification', {});
    await run('get_worlds_parental_link');
    await run('create_worlds_parent_invite');
    await run('withdraw_worlds_parent_invite');
    await run('accept_worlds_parent_invite', { code: 'ABCD-EFGH-JKLM', pin: '4826' });
    await run('list_worlds_parental_children');
    await run('get_worlds_parental_child', { childId: 'c1', days: 30 });
    await run('set_worlds_parental_controls', { childId: 'c1', pin: '4826', maxRating: 'teen', monthlySpendLimitCents: 0 });
    await run('change_worlds_parent_pin', { childId: 'c1', pin: '4826', newPin: '7391' });
    await run('unlink_worlds_parental_child', { childId: 'c1', pin: '7391' });
    await run('get_worlds_rating_questionnaire');
    await run('compute_worlds_rating', { answers: { version: 2 } });
    await run('list_worlds_transparency_reports');
    await run('get_worlds_transparency_report', { month: '2026-09' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/mature', 'PUT /v1/worlds/mature', 'POST /v1/worlds/mature/verify',
      'GET /v1/worlds/parental/me', 'POST /v1/worlds/parental/invite', 'DELETE /v1/worlds/parental/invite', 'POST /v1/worlds/parental/accept',
      'GET /v1/worlds/parental/children', 'GET /v1/worlds/parental/children/c1', 'PATCH /v1/worlds/parental/children/c1',
      'POST /v1/worlds/parental/children/c1/pin', 'POST /v1/worlds/parental/children/c1/unlink',
      'GET /v1/worlds/rating/questionnaire', 'POST /v1/worlds/rating/compute', 'GET /v1/worlds/transparency', 'GET /v1/worlds/transparency/2026-09',
    ]);
    expect(calls[8]!.arg).toEqual({ days: 30 });
    expect(calls[9]!.arg).toEqual({ pin: '4826', settings: { maxRating: 'teen', monthlySpendLimitCents: 0 } });
  });

  it('never offers Mature as a parental cap', () => {
    const t = worldsGuardiansTools.find((x) => x.name === 'set_worlds_parental_controls')!;
    expect((t.inputSchema.properties as Record<string, { enum?: string[] }>).maxRating!.enum).toEqual(['everyone', 'teen']);
  });
});
