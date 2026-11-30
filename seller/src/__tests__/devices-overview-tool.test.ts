/** devices_overview reads GET /v1/devices/overview (Settings › Apps & devices) and takes no arguments. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as string[]);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push(path);
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { deviceTools } = await import('../tools/devices.js');

describe('devices_overview', () => {
  it('reads the overview route', async () => {
    const tool = deviceTools.find((t) => t.name === 'devices_overview')!;
    expect(tool.inputSchema).toMatchObject({ type: 'object', properties: {} });
    await tool.handler({});
    expect(calls).toEqual(['/v1/devices/overview']);
  });
});
