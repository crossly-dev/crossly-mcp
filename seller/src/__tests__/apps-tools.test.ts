/**
 * The app-directory tools read /v1/apps (+ /earnings), are registered, and
 * offer NO verb that creates, edits, submits or mints a secret for an app:
 * that stays human-only in Settings → API & developers → OAuth apps (same stance as connected_apps).
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { appsTools } = await import('../tools/apps.js');

describe('app directory tools', () => {
  it('offer no verb that creates, edits or mints a secret', () => {
    for (const t of appsTools) expect(t.name).not.toMatch(/create|register|edit|update|submit|secret|delete/);
  });

  it('list_apps -> GET /v1/apps', async () => {
    calls.length = 0;
    await appsTools.find((t) => t.name === 'list_apps')!.handler({});
    expect(calls[0]).toEqual({ verb: 'GET', path: '/v1/apps' });
  });

  it('get_app -> GET /v1/apps/:clientId (url-encoded)', async () => {
    calls.length = 0;
    await appsTools.find((t) => t.name === 'get_app')!.handler({ clientId: 'client abc' });
    expect(calls[0]).toEqual({ verb: 'GET', path: '/v1/apps/client%20abc' });
  });

  it('app_earnings -> GET /v1/apps/:id/earnings (url-encoded)', async () => {
    calls.length = 0;
    await appsTools.find((t) => t.name === 'app_earnings')!.handler({ appId: 'app 1' });
    expect(calls[0]).toEqual({ verb: 'GET', path: '/v1/apps/app%201/earnings' });
  });
});
