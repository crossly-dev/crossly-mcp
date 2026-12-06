/**
 * The developer-app tools (spec DV1): reads of your stores' OAuth apps plus choosing the owning store, on literal
 * /v1 paths, and no verb that registers an app or mints a secret (that stays at a keyboard).
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, arg: body });
    return {};
  }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { developerAppsTools } = await import('../tools/developer-apps.js');
const tool = (n: string) => developerAppsTools.find((t) => t.name === n)!;

describe('developer app tools', () => {
  it('offer no verb that registers, edits, rotates or deletes', () => {
    for (const t of developerAppsTools) expect(t.name).not.toMatch(/create|register|update|rotate|secret|delete/);
  });

  it('list_developer_apps -> GET /v1/developer/apps with the store filter', async () => {
    calls.length = 0;
    await tool('list_developer_apps').handler({ storefrontId: 's1', status: 'needs_store' });
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/developer/apps' });
    expect(calls[0].arg).toMatchObject({ storefrontId: 's1', status: 'needs_store' });
  });

  it('get_developer_app -> GET /v1/developer/apps/:id (url-encoded)', async () => {
    calls.length = 0;
    await tool('get_developer_app').handler({ appId: 'a 1' });
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/developer/apps/a%201' });
  });

  it('set_developer_app_store -> PUT /v1/developer/apps/:id/store { storefrontId }', async () => {
    calls.length = 0;
    await tool('set_developer_app_store').handler({ appId: 'a1', storefrontId: 's2' });
    expect(calls[0]).toEqual({ verb: 'PUT', path: '/v1/developer/apps/a1/store', arg: { storefrontId: 's2' } });
  });

  it('is registered', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('../registry.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/developerAppsTools/);
  });
});
