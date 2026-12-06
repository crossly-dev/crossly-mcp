/** get_app_health reads GET /v1/developer/apps/:appId/health and is registered. */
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

const { openPlatformTools } = await import('../tools/open-platform.js');

describe('get_app_health', () => {
  it('reads the app health route with the app id encoded', async () => {
    const tool = openPlatformTools.find((t) => t.name === 'get_app_health')!;
    expect(tool.inputSchema).toMatchObject({ required: ['appId'] });
    await tool.handler({ appId: 'app 1' });
    expect(calls).toEqual(['/v1/developer/apps/app%201/health']);
  });
});
