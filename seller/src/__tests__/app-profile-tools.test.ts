/**
 * The app-profile tools hit /v1/developer/apps/:appId/{profile,listing}, are
 * registered, and never reach credentials: no tool registers an app, rotates
 * or mints a secret, or edits scopes / redirect URIs.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => { calls.push({ verb: 'GET', path }); return {}; }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async (path: string, body: unknown) => { calls.push({ verb: 'PATCH', path, body }); return {}; }),
  apiPut: vi.fn(async (path: string, body: unknown) => { calls.push({ verb: 'PUT', path, body }); return {}; }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { appProfileTools } = await import('../tools/app-profiles.js');
const tool = (name: string) => appProfileTools.find((t) => t.name === name)!;

describe('app profile tools', () => {

  it('cannot touch credentials, scopes or redirect URIs', () => {
    for (const t of appProfileTools) {
      expect(t.name).not.toMatch(/create|register|secret|delete|rotate/);
      const props = Object.keys((t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {});
      for (const banned of ['scopes', 'redirectUris', 'clientSecret', 'revShareBps', 'isPublic']) expect(props).not.toContain(banned);
    }
  });

  it('get_my_app_profile -> GET /v1/developer/apps/:appId/profile', async () => {
    calls.length = 0;
    await tool('get_my_app_profile').handler({ appId: 'app 1' });
    expect(calls[0]).toEqual({ verb: 'GET', path: '/v1/developer/apps/app%201/profile' });
  });

  it('update_app_profile -> PATCH with only the fields given (no appId in the body)', async () => {
    calls.length = 0;
    await tool('update_app_profile').handler({ appId: 'a1', tagline: 'Labels in one click', bannerUrl: null });
    expect(calls[0]).toEqual({ verb: 'PATCH', path: '/v1/developer/apps/a1/profile', body: { tagline: 'Labels in one click', bannerUrl: null } });
  });

  it('set_app_listed -> PUT /v1/developer/apps/:appId/listing', async () => {
    calls.length = 0;
    await tool('set_app_listed').handler({ appId: 'a1', listed: false });
    expect(calls[0]).toEqual({ verb: 'PUT', path: '/v1/developer/apps/a1/listing', body: { listed: false } });
  });
});
