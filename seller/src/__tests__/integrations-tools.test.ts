/**
 * Integrations MCP tools (spec IN2/IN8): each routed to its literal /v1 path, store-scoped through storeGet /
 * storeSend (storefrontId travels as X-Storefront-Id), every argument described.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; args?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'Which store.' } },
  storeGet: vi.fn(async (path: string, args?: unknown) => {
    calls.push({ verb: 'GET', path, args });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args?: unknown, key?: string) => {
    calls.push({ verb, path, args, key });
    return {};
  }),
}));

const { integrationTools } = await import('../tools/integrations.js');
const tool = (name: string) => integrationTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('integration tools', () => {
  it('are described, store-scoped, and describe every argument', () => {
    expect(integrationTools.map((t) => t.name).sort()).toEqual([
      'add_ai_key',
      'get_ai_key_resolution',
      'get_ai_routing',
      'list_ai_keys',
      'list_integrations',
      'remove_ai_key',
      'retest_ai_key',
      'set_ai_routing',
      'test_new_ai_key',
      'update_ai_key',
    ]);
    for (const t of integrationTools) {
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.inputSchema.properties).toHaveProperty('storefrontId');
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
  });

  it('route to the literal /v1 paths', async () => {
    await tool('list_integrations').handler({ storefrontId: 's1' });
    await tool('list_ai_keys').handler({});
    await tool('add_ai_key').handler({ provider: 'openai', apiKey: 'sk-x', grants: [{ scope: '*', priority: 1 }], idempotencyKey: 'k1' });
    await tool('update_ai_key').handler({ id: 'a1', label: 'Team' });
    await tool('remove_ai_key').handler({ id: 'a1' });
    await tool('retest_ai_key').handler({ id: 'a1' });
    await tool('test_new_ai_key').handler({ provider: 'groq', apiKey: 'gsk' });
    await tool('get_ai_routing').handler({});
    await tool('get_ai_key_resolution').handler({});
    await tool('set_ai_routing').handler({ scope: 'enhance-title', chain: [{ keyId: 'a1' }], enabled: true });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/integrations', args: { storefrontId: 's1' } },
      { verb: 'GET', path: '/v1/ai/keys', args: {} },
      { verb: 'POST', path: '/v1/ai/keys', args: { provider: 'openai', apiKey: 'sk-x', grants: [{ scope: '*', priority: 1 }] }, key: 'k1' },
      { verb: 'PATCH', path: '/v1/ai/keys/a1', args: { label: 'Team' }, key: undefined },
      { verb: 'DELETE', path: '/v1/ai/keys/a1', args: {}, key: undefined },
      { verb: 'POST', path: '/v1/ai/keys/a1/test', args: {}, key: undefined },
      { verb: 'POST', path: '/v1/ai/keys/test', args: { provider: 'groq', apiKey: 'gsk' }, key: undefined },
      { verb: 'GET', path: '/v1/ai/routing', args: {} },
      { verb: 'GET', path: '/v1/ai/keys/resolution', args: {} },
      { verb: 'PUT', path: '/v1/ai/routing/enhance-title', args: { chain: [{ keyId: 'a1' }], enabled: true }, key: undefined },
    ]);
  });
});
