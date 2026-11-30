/**
 * The connection health tool reads /v1/connections/health, and is registered.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as string[]);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push(path);
    return { data: [], meta: { expiringSoon: 0 } };
  }),
}));

const { connectionHealthTools } = await import('../tools/connection-health.js');

describe('connection health tool', () => {
  it('hits the documented /v1 route with no arguments', async () => {
    const tool = connectionHealthTools.find((t) => t.name === 'get_connections_health')!;
    expect(tool.inputSchema.properties).toEqual({});
    await tool.handler({});
    expect(calls).toEqual(['/v1/connections/health']);
  });
});
