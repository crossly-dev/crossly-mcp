/** Team Create + Toolbox tools: registered once, each on its v1 path. */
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

const { worldsTeamTools } = await import('../tools/worlds-team.js');
const { toolboxTools } = await import('../tools/toolbox.js');
const all = [...worldsTeamTools, ...toolboxTools];
const run = (n: string, a: Record<string, unknown>) => all.find((t) => t.name === n)!.handler(a);

describe('worlds team + toolbox tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('describe every argument', () => {
    for (const t of all) for (const [k, v] of Object.entries(t.inputSchema.properties)) expect((v as { description?: string }).description, `${t.name}.${k}`).toBeTruthy();
  });

  it('team, activity, splits and co-editing on /v1/worlds', async () => {
    await run('show_worlds_team', { experienceId: 'e1' });
    await run('invite_worlds_collaborator', { experienceId: 'e1', handle: 'maya', role: 'builder' });
    await run('set_worlds_collaborator_role', { experienceId: 'e1', userId: 'u2', role: 'editor' });
    await run('remove_worlds_collaborator', { experienceId: 'e1', userId: 'u2' });
    await run('list_worlds_collaborations', {});
    await run('accept_worlds_invite', { experienceId: 'e1' });
    await run('decline_worlds_invite', { experienceId: 'e1' });
    await run('list_worlds_activity', { experienceId: 'e1', limit: 5 });
    await run('revert_worlds_activity', { experienceId: 'e1', activityId: 'a1' });
    await run('get_worlds_splits', { experienceId: 'e1' });
    await run('set_worlds_splits', { experienceId: 'e1', shares: [{ userId: 'u1', bps: 10000 }] });
    await run('get_worlds_collab_session', { experienceId: 'e1', placeId: 'p1' });
    await run('list_worlds_collab_ops', { experienceId: 'e1', placeId: 'p1', since: 4 });
    await run('send_worlds_collab_ops', { experienceId: 'e1', placeId: 'p1', baseSeq: 4, ops: [{ t: 'delete', id: 'n1' }] });
    await run('save_worlds_collab', { experienceId: 'e1', placeId: 'p1' });
    await run('list_worlds_script_drafts', { experienceId: 'e1', placeId: 'p1' });
    await run('save_worlds_script_draft', { experienceId: 'e1', placeId: 'p1', nodeId: 'n9', source: 'x' });
    await run('commit_worlds_script', { experienceId: 'e1', placeId: 'p1', nodeId: 'n9' });
    await run('discard_worlds_script_draft', { experienceId: 'e1', placeId: 'p1', nodeId: 'n9' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/experiences/e1/team',
      'POST /v1/worlds/experiences/e1/collaborators',
      'PATCH /v1/worlds/experiences/e1/collaborators/u2',
      'DELETE /v1/worlds/experiences/e1/collaborators/u2',
      'GET /v1/worlds/collaborations',
      'POST /v1/worlds/collaborations/e1/accept',
      'POST /v1/worlds/collaborations/e1/decline',
      'GET /v1/worlds/experiences/e1/activity',
      'POST /v1/worlds/experiences/e1/activity/a1/revert',
      'GET /v1/worlds/experiences/e1/splits',
      'PUT /v1/worlds/experiences/e1/splits',
      'GET /v1/worlds/experiences/e1/places/p1/collab',
      'GET /v1/worlds/experiences/e1/places/p1/collab/ops',
      'POST /v1/worlds/experiences/e1/places/p1/collab/ops',
      'POST /v1/worlds/experiences/e1/places/p1/collab/save',
      'GET /v1/worlds/experiences/e1/places/p1/collab/scripts',
      'PUT /v1/worlds/experiences/e1/places/p1/collab/scripts/n9',
      'POST /v1/worlds/experiences/e1/places/p1/collab/scripts/n9/commit',
      'DELETE /v1/worlds/experiences/e1/places/p1/collab/scripts/n9',
    ]);
    expect(calls[1]!.arg).toEqual({ handle: 'maya', role: 'builder' });
    expect(calls[7]!.arg).toEqual({ limit: 5 });
    expect(calls[12]!.arg).toEqual({ since: 4 });
    expect(calls[13]!.arg).toEqual({ baseSeq: 4, ops: [{ t: 'delete', id: 'n1' }] });
  });

  it('toolbox on /v1/toolbox', async () => {
    await run('search_toolbox', { q: 'door', kind: 'model' });
    await run('show_toolbox_asset', { assetId: 'a1' });
    await run('use_toolbox_asset', { assetId: 'a1', experienceId: 'e1', placeId: 'p1', insert: true });
    await run('buy_toolbox_asset', { assetId: 'a1' });
    await run('get_toolbox_purchase', { purchaseId: 'pu1' });
    await run('refund_toolbox_purchase', { purchaseId: 'pu1' });
    await run('get_toolbox_library', {});
    await run('list_my_toolbox_assets', {});
    await run('publish_toolbox_asset', { kind: 'model', name: 'Door', payload: { nodes: [{ class: 'Part' }] } });
    await run('update_toolbox_asset', { assetId: 'a1', priceCents: 199 });
    await run('publish_toolbox_version', { assetId: 'a1', payload: { nodes: [] }, notes: 'v2' });
    await run('retire_toolbox_asset', { assetId: 'a1' });
    await run('list_toolbox_sales', { limit: 10 });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/toolbox/assets',
      'GET /v1/toolbox/assets/a1',
      'POST /v1/toolbox/assets/a1/use',
      'POST /v1/toolbox/assets/a1/purchase',
      'GET /v1/toolbox/purchases/pu1',
      'POST /v1/toolbox/purchases/pu1/refund',
      'GET /v1/toolbox/library',
      'GET /v1/toolbox/mine',
      'POST /v1/toolbox/assets',
      'PATCH /v1/toolbox/assets/a1',
      'POST /v1/toolbox/assets/a1/versions',
      'POST /v1/toolbox/assets/a1/retire',
      'GET /v1/toolbox/sales',
    ]);
    expect(calls[2]!.arg).toEqual({ experienceId: 'e1', placeId: 'p1', insert: true });
    expect(calls[9]!.arg).toEqual({ priceCents: 199 });
  });
});
