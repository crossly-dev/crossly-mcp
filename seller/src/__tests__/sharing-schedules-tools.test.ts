/** The sharing schedule tools map onto /v1/automation/sharing-schedules[/:id[/run]] and /options. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ m: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'PATCH', path, arg: body, key });
    return {};
  }),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ m: 'DELETE', path, key });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { sharingSchedules } = await import('../tools/automation/sharing.js');
const { automationTools } = await import('../tools/automation.js');
const tool = (name: string) => sharingSchedules.find((t) => t.name === name)!;
const BASE = '/v1/automation/sharing-schedules';

describe('sharing schedule tools', () => {
  it('are registered with the automation tools', () => {
    expect(automationTools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'sharing_schedules_options',
        'sharing_schedules_list',
        'sharing_schedule_create',
        'sharing_schedule_update',
        'sharing_schedule_delete',
        'sharing_schedule_run_now',
      ]),
    );
  });

  it('call their routes, the id in the path and the idempotency key apart from the body', async () => {
    calls.length = 0;
    await tool('sharing_schedules_options').handler({});
    await tool('sharing_schedules_list').handler({});
    await tool('sharing_schedule_create').handler({ platform: 'poshmark', roundsPerDay: 4, idempotencyKey: 'k1' });
    await tool('sharing_schedule_update').handler({ id: 's1', enabled: false });
    await tool('sharing_schedule_delete').handler({ id: 's1' });
    await tool('sharing_schedule_run_now').handler({ id: 's1', idempotencyKey: 'k2' });
    expect(calls).toEqual([
      { m: 'GET', path: `${BASE}/options` },
      { m: 'GET', path: BASE },
      { m: 'POST', path: BASE, arg: { platform: 'poshmark', roundsPerDay: 4 }, key: 'k1' },
      { m: 'PATCH', path: `${BASE}/s1`, arg: { enabled: false }, key: undefined },
      { m: 'DELETE', path: `${BASE}/s1`, key: undefined },
      { m: 'POST', path: `${BASE}/s1/run`, arg: {}, key: 'k2' },
    ]);
  });

  it('create needs only the marketplace', () => {
    expect(tool('sharing_schedule_create').inputSchema.required).toEqual(['platform']);
  });
});
