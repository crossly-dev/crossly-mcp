/** Carnival Studio tools: registered once, each on its v1 path. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);
vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, arg: body }); return {}; }),
  apiPatch: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PATCH', path, arg: body }); return {}; }),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldsStudioTools } = await import('../tools/worlds-studio.js');
const run = (n: string, a: Record<string, unknown>) => worldsStudioTools.find((t) => t.name === n)!.handler(a);

describe('worlds studio tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('walk the publish flow on /v1/worlds', async () => {
    const project = { world: { name: 'X' }, place: { format: 'crossly-place/1', services: {} } };
    await run('get_worlds_draft', { experienceId: 'e1', placeId: 'p1' });
    await run('save_worlds_draft', { experienceId: 'e1', placeId: 'p1', project, baseRevision: 2 });
    await run('check_worlds_place', { experienceId: 'e1', placeId: 'p1', project });
    await run('cloud_test_worlds_place', { experienceId: 'e1', placeId: 'p1' });
    await run('start_worlds_publish', { experienceId: 'e1', placeId: 'p1', notes: 'v2' });
    await run('update_worlds_publish', { experienceId: 'e1', requestId: 'r1', access: 'public' });
    await run('submit_worlds_publish', { experienceId: 'e1', requestId: 'r1' });
    await run('rollout_worlds_publish', { experienceId: 'e1', requestId: 'r1', percent: 5 });
    await run('halt_worlds_publish', { experienceId: 'e1', requestId: 'r1' });
    await run('rollback_worlds_place', { experienceId: 'e1', placeId: 'p1', versionId: 'v1' });
    await run('list_worlds_shop_listings', { q: 'tee' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/experiences/e1/places/p1/draft',
      'PUT /v1/worlds/experiences/e1/places/p1/draft',
      'POST /v1/worlds/experiences/e1/places/p1/checks',
      'POST /v1/worlds/experiences/e1/places/p1/test',
      'POST /v1/worlds/experiences/e1/places/p1/publishes',
      'PATCH /v1/worlds/experiences/e1/publishes/r1',
      'POST /v1/worlds/experiences/e1/publishes/r1/submit',
      'POST /v1/worlds/experiences/e1/publishes/r1/rollout',
      'POST /v1/worlds/experiences/e1/publishes/r1/halt',
      'POST /v1/worlds/experiences/e1/places/p1/versions/v1/rollback',
      'GET /v1/worlds/shop-listings',
    ]);
    expect(calls[1]!.arg).toEqual({ project, baseRevision: 2 });
    expect(calls[5]!.arg).toEqual({ access: 'public' });
    expect(calls[7]!.arg).toEqual({ percent: 5 });
  });
});
