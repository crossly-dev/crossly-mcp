/** Worlds analytics + live-ops tools: each on its v1 path and verb (registration: registry.test.ts). */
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

const { worldsAnalyticsTools } = await import('../tools/worlds-analytics.js');
const run = (n: string, a: Record<string, unknown>) => worldsAnalyticsTools.find((t) => t.name === n)!.handler(a);

describe('worlds analytics tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('are the 23 tools', () => {
    expect(worldsAnalyticsTools).toHaveLength(23);
  });

  it('call the v1 analytics + live-ops paths', async () => {
    await run('get_worlds_analytics', { experienceId: 'e1', report: 'retention', segment: 'src:plaza' });
    await run('query_worlds_custom_event', { experienceId: 'e1', name: 'boss', agg: 'players', groupBy: 'boss' });
    await run('get_worlds_config', { experienceId: 'e1' });
    await run('put_worlds_config', { experienceId: 'e1', values: { speed: 16 }, baseVersion: 3 });
    await run('set_worlds_config_values', { experienceId: 'e1', set: { speed: 20 } });
    await run('rollback_worlds_config', { experienceId: 'e1', version: 2 });
    await run('create_worlds_experiment', { experienceId: 'e1', key: 'tut', variants: [{ name: 'control', weight: 50 }, { name: 'short', weight: 50 }] });
    await run('start_worlds_experiment', { experienceId: 'e1', experimentId: 'x1' });
    await run('ship_worlds_experiment', { experienceId: 'e1', experimentId: 'x1', variant: 'short' });
    await run('create_worlds_live_event', { experienceId: 'e1', name: 'Double XP', startsAt: '2026-11-01T00:00:00Z', endsAt: '2026-11-02T00:00:00Z' });
    await run('cancel_worlds_live_event', { experienceId: 'e1', eventId: 'v1' });
    await run('put_worlds_alert_settings', { experienceId: 'e1', quietStart: 22, quietEnd: 7 });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/experiences/e1/analytics/retention',
      'POST /v1/worlds/experiences/e1/analytics/query',
      'GET /v1/worlds/experiences/e1/configs',
      'PUT /v1/worlds/experiences/e1/configs',
      'PATCH /v1/worlds/experiences/e1/configs/values',
      'POST /v1/worlds/experiences/e1/configs/rollback',
      'POST /v1/worlds/experiences/e1/experiments',
      'POST /v1/worlds/experiences/e1/experiments/x1/start',
      'POST /v1/worlds/experiences/e1/experiments/x1/ship',
      'POST /v1/worlds/experiences/e1/events',
      'POST /v1/worlds/experiences/e1/events/v1/cancel',
      'PUT /v1/worlds/experiences/e1/alerts/settings',
    ]);
    expect(calls[0]!.arg).toEqual({ segment: 'src:plaza' });
    expect(calls[3]!.arg).toEqual({ values: { speed: 16 }, baseVersion: 3 });
  });
});
