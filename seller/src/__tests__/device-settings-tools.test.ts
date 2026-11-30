/** A paired computer's controls and activity map onto /v1/devices/:id/settings and /activity, the id in the path. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: unknown) => {
    calls.push({ m: 'PATCH', path, arg: body, key });
    return {};
  }),
  apiDelete: vi.fn(async () => ({})),
}));

const { deviceTools } = await import('../tools/devices.js');
const tool = (name: string) => deviceTools.find((t) => t.name === name)!;

describe('device settings tools', () => {
  it('describe every argument', () => {
    for (const name of ['get_device_settings', 'update_device_settings', 'device_activity']) {
      const props = (tool(name).inputSchema as { properties: Record<string, { description?: string }> }).properties;
      for (const [k, v] of Object.entries(props)) expect(v.description, `${name}.${k}`).toBeTruthy();
    }
  });

  it('call the v1 routes with the id in the path and only the changed fields in the body', async () => {
    calls.length = 0;
    await tool('get_device_settings').handler({ deviceId: 'd 1' });
    await tool('update_device_settings').handler({
      deviceId: 'd1',
      backupSchedule: 'weekly',
      keepWarmAccountIds: null,
      idempotencyKey: 'k1',
    });
    await tool('device_activity').handler({ deviceId: 'd1', kind: 'print' });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/devices/d%201/settings', arg: undefined },
      { m: 'PATCH', path: '/v1/devices/d1/settings', arg: { backupSchedule: 'weekly', keepWarmAccountIds: null }, key: 'k1' },
      { m: 'GET', path: '/v1/devices/d1/activity', arg: { kind: 'print', limit: undefined } },
    ]);
  });
});
