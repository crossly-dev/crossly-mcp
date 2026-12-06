/** Studio MCP tools (04 §11): each on its v1 path, every argument described (registration: registry.test.ts). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);
vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, arg: body }); return {}; }),
  apiPatch: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PATCH', path, arg: body }); return {}; }),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async (path: string, _key?: string, query?: unknown) => { calls.push({ verb: 'DELETE', path, arg: query }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { studioTools } = await import('../tools/studio.js');
const run = (n: string, a: Record<string, unknown>) => studioTools.find((t) => t.name === n)!.handler(a);
const P = { experienceId: 'e1', placeId: 'p1' };
const B = '/v1/worlds/experiences/e1/places/p1/studio';

describe('studio tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('cover the 04 §11 set, every argument described', () => {
    for (const t of studioTools) {
      for (const [arg, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${arg}`).toBeTruthy();
      }
    }
    for (const n of ['studio_get_tree', 'studio_get_properties', 'studio_set_properties', 'studio_insert', 'studio_delete', 'studio_read_script', 'studio_write_script',
      'studio_playtest', 'studio_stop', 'studio_output', 'studio_screenshot', 'studio_toolbox_search', 'studio_insert_asset', 'studio_problems', 'studio_publish', 'studio_analytics']) {
      expect(studioTools.some((t) => t.name === n), n).toBe(true);
    }
  });

  it('turn single-step tools into one-step batches on …/studio/edits', async () => {
    await run('studio_set_properties', { ...P, path: 'Workspace.Floor', props: { Color: '#112233' }, note: 'paint' });
    await run('studio_insert', { ...P, parentPath: 'Workspace', class: 'Part', name: 'Wall', props: { Anchored: true }, batch: 'b1' });
    await run('studio_move', { ...P, path: 'Workspace.Wall', parentPath: 'Workspace.Lobby' });
    await run('studio_delete', { ...P, path: 'Workspace.Wall' });
    await run('studio_edit', { ...P, edits: [{ op: 'delete', path: 'Workspace.X' }] });
    expect(calls.every((c) => c.verb === 'POST' && c.path === `${B}/edits`)).toBe(true);
    expect(calls[0]!.arg).toEqual({ edits: [{ op: 'set', path: 'Workspace.Floor', props: { Color: '#112233' } }], note: 'paint' });
    expect(calls[1]!.arg).toEqual({ edits: [{ op: 'insert', parentPath: 'Workspace', class: 'Part', name: 'Wall', props: { Anchored: true } }], batch: 'b1' });
    expect(calls[2]!.arg).toEqual({ edits: [{ op: 'move', path: 'Workspace.Wall', parentPath: 'Workspace.Lobby' }] });
    expect(calls[3]!.arg).toEqual({ edits: [{ op: 'delete', path: 'Workspace.Wall' }] });
  });

  it('walk read → script → check → test → output → publish → analytics on /v1', async () => {
    await run('studio_get_classes', { name: 'Part' });
    await run('studio_get_tree', { ...P, path: 'Workspace', depth: 2 });
    await run('studio_get_properties', { ...P, path: 'Workspace.Floor' });
    await run('studio_find', { ...P, class: 'Part' });
    await run('studio_screenshot', { ...P, view: 'top', labels: false });
    await run('studio_read_script', { ...P, path: 'ServerScripts.Main' });
    await run('studio_write_script', { ...P, path: 'ServerScripts.Main', source: 'print(1)' });
    await run('studio_commit_script', { ...P, path: 'ServerScripts.Main' });
    await run('studio_discard_script', { ...P, path: 'ServerScripts.Main' });
    await run('studio_problems', P);
    await run('studio_playtest', P);
    await run('studio_output', { ...P, since: 4 });
    await run('studio_stop', P);
    await run('studio_toolbox_search', { q: 'tree', kind: 'model' });
    await run('studio_insert_asset', { ...P, assetId: 'a1', parentPath: 'Workspace' });
    await run('studio_publish', { ...P, access: 'unlisted' });
    await run('studio_analytics', { experienceId: 'e1', report: 'retention', from: '2026-10-01' });
    await run('studio_undo', { experienceId: 'e1', activityId: 'act1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/studio/classes',
      `GET ${B}/tree`, `GET ${B}/instance`, `GET ${B}/find`, `GET ${B}/snapshot`,
      `GET ${B}/script`, `PUT ${B}/script`, `POST ${B}/script/commit`, `DELETE ${B}/script`,
      `GET ${B}/problems`, `POST ${B}/playtest`, `GET ${B}/output`, `POST ${B}/playtest/stop`,
      'GET /v1/toolbox/assets', `POST ${B}/insert-asset`, `POST ${B}/publish`,
      'GET /v1/worlds/experiences/e1/analytics/retention',
      'POST /v1/worlds/experiences/e1/activity/act1/revert',
    ]);
    expect(calls[4]!.arg).toEqual({ view: 'top', labels: 'false' });
    expect(calls[6]!.arg).toEqual({ path: 'ServerScripts.Main', source: 'print(1)' });
    expect(calls[8]!.arg).toEqual({ path: 'ServerScripts.Main' });
    expect(calls[15]!.arg).toEqual({ access: 'unlisted' });
    expect(calls[16]!.arg).toEqual({ from: '2026-10-01' });
  });
});
