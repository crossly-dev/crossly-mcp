/**
 * Policies rebuild (spec PO) MCP tools: described schemas, routed to their /v1 paths; the preset tools take the
 * `pricing` kind and create without a body; the price-rule tools say rules are Pricing policies now.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(
  () => [] as Array<{ verb: string; path: string; query?: unknown; body?: unknown; key?: string }>,
);

vi.mock('../api.js', () => ({
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'Which store.' } },
  // The store-scoped helpers (policy presets are per store): storefrontId goes to the header, the rest is recorded.
  storeGet: vi.fn(async (path: string, args: Record<string, unknown> = {}) => {
    const rest = Object.fromEntries(Object.entries(args).filter(([k, v]) => k !== 'storefrontId' && v !== undefined));
    calls.push({ verb: 'GET', path, query: Object.keys(rest).length > 0 ? rest : undefined });
    return {};
  }),
  storeSend: vi.fn(async (method: string, path: string, args: Record<string, unknown> = {}, key?: string) => {
    const body = Object.fromEntries(Object.entries(args).filter(([k]) => k !== 'storefrontId'));
    calls.push({ verb: method, path, body, key });
    return {};
  }),
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PUT', path, body, key });
    return {};
  }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { policyDetailTools } = await import('../tools/policy-detail.js');
const { policyPresetsTools } = await import('../tools/policy-presets.js');
const { priceRulesTools } = await import('../tools/price-rules.js');
const tool = (name: string) => policyDetailTools.find((t) => t.name === name)!;
const preset = (name: string) => policyPresetsTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('policy detail tools', () => {
  it('are the six named tools, with described schemas', () => {
    expect(policyDetailTools.map((t) => t.name).sort()).toEqual([
      'duplicate_policy_preset',
      'get_general_policies',
      'get_policy_preset',
      'list_policy_accounts',
      'set_general_policies',
      'set_policy_applications',
    ]);
    for (const t of policyDetailTools) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.description.length).toBeGreaterThan(80);
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
    expect(tool('set_policy_applications').inputSchema.required).toEqual(['id', 'applications']);
    expect(tool('set_general_policies').inputSchema.required).toEqual(['enabled']);
  });

  it('route to the /v1 paths', async () => {
    await tool('get_policy_preset').handler({ id: 'p 1' });
    await tool('list_policy_accounts').handler({});
    await tool('set_policy_applications').handler({
      id: 'p 1',
      applications: [{ platform: 'ebay', connectionId: 'c1', mode: 'marketplace', marketplacePolicyId: 'f1' }],
      idempotencyKey: 'k-1',
    });
    await tool('duplicate_policy_preset').handler({ id: 'p 1', idempotencyKey: 'k-2' });
    await tool('get_general_policies').handler({});
    await tool('set_general_policies').handler({
      enabled: true,
      scope: 'all',
      actions: { closeShop: false },
      idempotencyKey: 'k-3',
    });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/policy-presets/p%201', query: undefined },
      { verb: 'GET', path: '/v1/policy-presets/accounts', query: undefined },
      {
        verb: 'PUT',
        path: '/v1/policy-presets/p%201/applications',
        body: {
          applications: [{ platform: 'ebay', connectionId: 'c1', mode: 'marketplace', marketplacePolicyId: 'f1' }],
        },
        key: 'k-1',
      },
      { verb: 'POST', path: '/v1/policy-presets/p%201/duplicate', body: {}, key: 'k-2' },
      { verb: 'GET', path: '/v1/policies/general', query: undefined },
      {
        verb: 'PUT',
        path: '/v1/policies/general',
        body: { vacation: { enabled: true, scope: 'all', actions: { closeShop: false } } },
        key: 'k-3',
      },
    ]);
  });
});

describe('preset tools take the pricing kind', () => {
  it('list and create offer pricing, and create needs no body', async () => {
    const kindEnum = (name: string) =>
      (preset(name).inputSchema.properties as Record<string, { enum?: string[] }>).kind?.enum ?? [];
    expect(kindEnum('list_policy_presets')).toContain('pricing');
    expect(kindEnum('create_policy_preset')).toContain('pricing');
    expect(preset('create_policy_preset').inputSchema.required).toEqual(['kind', 'name']);
    await preset('create_policy_preset').handler({ kind: 'pricing', name: 'eBay +10%', policy: { adjustPercent: 10 } });
    expect(calls[0]).toMatchObject({
      verb: 'POST',
      path: '/v1/policy-presets',
      body: { kind: 'pricing', name: 'eBay +10%' },
    });
  });

  it('the price-rule tools still exist and say rules are Pricing policies now', () => {
    const list = priceRulesTools.find((t) => t.name === 'list_price_rules')!;
    expect(list.description).toMatch(/now Pricing policies/);
  });
});
