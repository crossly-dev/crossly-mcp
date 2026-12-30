/**
 * get_glance maps onto GET /v1/glance, is read-only, and is served by the analytics toolset: never by the hosted
 * default, whose 93 tools are pinned (views.test.ts, fixtures/directory-tools.fingerprints.json).
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; query: unknown }>);

// Only apiGet is replaced: the toolset selection below loads every tool module, and they read other exports of api.js.
vi.mock('../api.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  apiGet: vi.fn(async (path: string, query: unknown) => {
    calls.push({ path, query });
    return {};
  }),
}));

const { glanceTools } = await import('../tools/glance.js');
const { toolHints } = await import('../annotations.js');
const { selectTools } = await import('../toolsets.js');

const tool = glanceTools.find((t) => t.name === 'get_glance')!;

describe('get_glance', () => {
  it('reads GET /v1/glance with the order cap and the time zone', async () => {
    calls.length = 0;
    await tool.handler({ orders: 5, tz: 'America/New_York' });
    await tool.handler({});
    expect(calls).toEqual([
      { path: '/v1/glance', query: { orders: 5, tz: 'America/New_York' } },
      { path: '/v1/glance', query: { orders: undefined, tz: undefined } },
    ]);
  });

  it('is annotated read-only and takes the route limits: orders 0-20, default 12', () => {
    expect(toolHints(tool)).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(tool.inputSchema.properties.orders).toMatchObject({ type: 'integer', minimum: 0, maximum: 20, default: 12 });
    expect(tool.inputSchema.additionalProperties).toBe(false);
  });

  it('is served by the analytics toolset, by core and by all, never by the hosted default', () => {
    const names = (spec: string | null, fallback: 'all' | 'directory') =>
      selectTools(spec, fallback).tools.map((t) => t.name);
    expect(names('analytics', 'directory')).toContain('get_glance');
    expect(names('core', 'directory')).toContain('get_glance');
    expect(names(null, 'all')).toContain('get_glance');
    expect(names(null, 'directory')).not.toContain('get_glance');
  });

  it('says nothing about how a marketplace is reached', () => {
    expect(tool.description).not.toMatch(/cookie|extension|session|browser|scrap|log ?in|sign ?in|partner|official/i);
  });
});
