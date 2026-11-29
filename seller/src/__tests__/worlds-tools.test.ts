/**
 * Crossly Carnival tools: registered once, hitting the v1 paths, and packing a
 * project folder into the bundle format the api checks.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, arg: body }); return { data: { id: 'v-new' } }; }),
  apiPatch: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PATCH', path, arg: body }); return {}; }),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldsTools, packFolder } = await import('../tools/worlds.js');
const tool = (n: string) => worldsTools.find((t) => t.name === n)!;

describe('worlds tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('create, state changes and join go to /v1/worlds', async () => {
    await tool('create_worlds_experience').handler({ name: 'Obby' });
    await tool('set_worlds_experience_state').handler({ experienceId: 'e1', state: 'open' });
    await tool('join_worlds_experience').handler({ experienceId: 'e1', followUserId: 'u2' });
    await tool('update_worlds_place').handler({ experienceId: 'e1', placeId: 'p1', maxPlayers: 20 });
    await tool('set_worlds_start_place').handler({ experienceId: 'e1', placeId: 'p1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'POST /v1/worlds/experiences',
      'POST /v1/worlds/experiences/e1/open',
      'POST /v1/worlds/experiences/e1/join',
      'PATCH /v1/worlds/experiences/e1/places/p1',
      'POST /v1/worlds/experiences/e1/places/p1/start',
    ]);
    expect(calls[2]!.arg).toEqual({ followUserId: 'u2' });
  });

  it('uploads a project folder as a bundle and starts publishing it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'worlds-mcp-'));
    try {
      await writeFile(join(dir, 'world.json'), '{"name":"Obby"}');
      await writeFile(join(dir, 'place.json'), '{"format":"crossly-place/1","services":{}}');
      await mkdir(join(dir, 'src', 'server'), { recursive: true });
      await writeFile(join(dir, 'src', 'server', 'Main.server.ts'), 'export {};');
      await mkdir(join(dir, 'node_modules', 'x'), { recursive: true });
      await writeFile(join(dir, 'node_modules', 'x', 'index.js'), '');
      await writeFile(join(dir, 'model.glb'), 'binary');
      const b = await packFolder(dir);
      expect(b.files.map((f) => f.path)).toEqual(['place.json', 'src/server/Main.server.ts', 'world.json']);
      await tool('upload_worlds_place_folder').handler({ experienceId: 'e1', placeId: 'p1', folder: dir, publish: true });
      expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
        'POST /v1/worlds/experiences/e1/places/p1/versions',
        'POST /v1/worlds/experiences/e1/places/p1/publishes',
      ]);
      expect((calls[0]!.arg as { bundle: { format: string } }).bundle.format).toBe('crossly-worlds-project/1');
      expect(calls[1]!.arg).toEqual({ versionId: 'v-new', notes: undefined });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses a folder that is not a place project', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'worlds-mcp-'));
    try {
      await expect(packFolder(dir)).rejects.toThrow(/world\.json/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
