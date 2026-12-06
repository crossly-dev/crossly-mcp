/**
 * Creator Studio access tools: registered, hitting the v1 paths, and never
 * minting a key without an IP allowlist in the schema.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, arg: body }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async (path: string) => { calls.push({ verb: 'DELETE', path }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { creatorPlatformTools } = await import('../tools/creator-platform.js');
const tool = (n: string) => creatorPlatformTools.find((t) => t.name === n)!;

describe('creator platform tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('issue requires an IP allowlist', () => {
    expect((tool('issue_experience_key').inputSchema as { required: string[] }).required).toEqual(expect.arrayContaining(['name', 'scopes', 'ipAllowlist']));
  });

  it('hit the v1 paths', async () => {
    await tool('get_creator_entitlements').handler({});
    await tool('list_experience_keys').handler({ limit: 5 });
    await tool('issue_experience_key').handler({ name: 'CI', scopes: ['worlds:read'], ipAllowlist: ['10.0.0.0/8'] });
    await tool('rotate_experience_key').handler({ id: 'k1', overlapHours: 2 });
    await tool('revoke_experience_key').handler({ id: 'k1' });
    await tool('list_world_game_package_receipts').handler({ id: 'p1', cursor: 'c' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/creator/entitlements',
      'GET /v1/creator/experience-keys',
      'POST /v1/creator/experience-keys',
      'POST /v1/creator/experience-keys/k1/rotate',
      'DELETE /v1/creator/experience-keys/k1',
      'GET /v1/world/games/packages/p1/receipts',
    ]);
    expect(calls[3].arg).toEqual({ overlapHours: 2 });
  });

  it('filters keys to one game', async () => {
    calls.length = 0;
    await tool('list_experience_keys').handler({ experienceId: 'g1' });
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/creator/experience-keys' });
    expect(calls[0]!.arg).toEqual({ experienceId: 'g1' });
  });
});
