/** Worlds safety tools: each on its v1 path (registration: registry.test.ts). */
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

const { worldsSafetyTools } = await import('../tools/worlds-safety.js');
const run = (n: string, a: Record<string, unknown>) => worldsSafetyTools.find((t) => t.name === n)!.handler(a);

describe('worlds safety tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('describe every argument', () => {
    for (const t of worldsSafetyTools) {
      for (const [k, v] of Object.entries((t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {})) {
        expect(v.description, `${t.name}.${k}`).toBeTruthy();
      }
    }
  });

  it('call the v1 safety paths', async () => {
    await run('get_worlds_policy', {});
    await run('report_worlds_content', { targetKind: 'chat_line', experienceId: 'e1', serverId: 'srv_a', chatLineId: 'l1', reason: 'hate' });
    await run('get_worlds_moderation', { experienceId: 'e1' });
    await run('list_worlds_reports', { experienceId: 'e1', limit: 10 });
    await run('appeal_worlds_action', { experienceId: 'e1', actionId: 'a1', statement: 'The sign was a quote from the book.' });
    await run('list_worlds_appeals', {});
    await run('list_worlds_bans', { experienceId: 'e1' });
    await run('ban_worlds_player', { experienceId: 'e1', sub: 'AbCdEfGh12', duration: 3600, reason: 'griefing' });
    await run('get_worlds_ban', { experienceId: 'e1', sub: 'AbCdEfGh12' });
    await run('unban_worlds_player', { experienceId: 'e1', sub: 'AbCdEfGh12' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/policy/me',
      'POST /v1/worlds/reports',
      'GET /v1/worlds/experiences/e1/moderation',
      'GET /v1/worlds/experiences/e1/moderation/reports',
      'POST /v1/worlds/experiences/e1/moderation/appeals',
      'GET /v1/worlds/appeals',
      'GET /v1/worlds/experiences/e1/bans',
      'POST /v1/worlds/experiences/e1/bans',
      'GET /v1/worlds/experiences/e1/bans/AbCdEfGh12',
      'DELETE /v1/worlds/experiences/e1/bans/AbCdEfGh12',
    ]);
    expect(calls[7]!.arg).toEqual({ sub: 'AbCdEfGh12', duration: 3600, reason: 'griefing' });
    expect(calls[3]!.arg).toEqual({ limit: 10 });
  });

  it('list and file a game appeal on the literal v1 path', async () => {
    await run('list_worlds_game_appeals', { experienceId: 'e1' });
    await run('file_worlds_game_appeal', {
      experienceId: 'e1',
      kind: 'version',
      targetId: 'req-1',
      reason: 'The flagged http call goes to our own documented leaderboard host.',
      evidence: ['https://example.test/doc'],
    });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/experiences/e1/moderation/appeals',
      'POST /v1/worlds/experiences/e1/moderation/appeals',
    ]);
    expect(calls[1]!.arg).toEqual({
      kind: 'version',
      targetId: 'req-1',
      reason: 'The flagged http call goes to our own documented leaderboard host.',
      evidence: ['https://example.test/doc'],
    });
  });
});
