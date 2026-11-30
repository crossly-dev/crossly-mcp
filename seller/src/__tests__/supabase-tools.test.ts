/**
 * Supabase sync MCP tools: account-scoped (no storefrontId), each routed to its literal /v1 path, every argument
 * described.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, body });
    return {};
  }),
  apiDelete: vi.fn(async (path: string) => {
    calls.push({ verb: 'DELETE', path });
    return {};
  }),
}));

const { supabaseTools } = await import('../tools/supabase.js');
const tool = (name: string) => supabaseTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('supabase tools', () => {
  it('are described and describe every argument', () => {
    expect(supabaseTools.map((t) => t.name).sort()).toEqual([
      'disconnect_supabase',
      'get_supabase_connect_url',
      'get_supabase_sync',
      'list_supabase_projects',
      'set_supabase_project',
      'sync_supabase_now',
    ]);
    for (const t of supabaseTools) {
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.inputSchema.properties).not.toHaveProperty('storefrontId');
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
  });

  it('route to the literal /v1 paths', async () => {
    await tool('get_supabase_sync').handler({});
    await tool('get_supabase_connect_url').handler({});
    await tool('list_supabase_projects').handler({});
    await tool('set_supabase_project').handler({ ref: 'abcdefghijklmnopqrst' });
    await tool('sync_supabase_now').handler({ idempotencyKey: 'k1' });
    await tool('disconnect_supabase').handler({});
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/integrations/supabase' },
      { verb: 'POST', path: '/v1/integrations/supabase/connect-url', body: {}, key: undefined },
      { verb: 'GET', path: '/v1/integrations/supabase/projects' },
      { verb: 'PUT', path: '/v1/integrations/supabase/project', body: { ref: 'abcdefghijklmnopqrst' } },
      { verb: 'POST', path: '/v1/integrations/supabase/sync', body: {}, key: 'k1' },
      { verb: 'DELETE', path: '/v1/integrations/supabase' },
    ]);
  });
});
