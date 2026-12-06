/**
 * Location-policy MCP tools: each with a described schema (registration:
 * registry.test.ts), each routed to its /v1 path; the policy-preset tools document
 * `locationRules` with a concrete example.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(
  () => [] as Array<{ verb: string; path: string; query?: unknown; body?: unknown; key?: string }>,
);

vi.mock('../api.js', () => ({
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'Which store.' } },
  storeGet: vi.fn(async () => ({})),
  storeSend: vi.fn(async () => ({})),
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

const { geoTools } = await import('../tools/geo.js');
const { policyPresetsTools } = await import('../tools/policy-presets.js');
const tool = (name: string) => geoTools.find((t) => t.name === name)!;

const NAMES = [
  'check_ship_to_location',
  'list_marketplace_policy_management',
  'list_marketplace_policy_options',
  'lookup_postal_code',
  'search_metro_areas',
  'set_marketplace_policy_management',
];

beforeEach(() => {
  calls.length = 0;
});

describe('geo + marketplace-management tools', () => {
  it('are the six named tools, with described schemas', () => {
    expect(geoTools.map((t) => t.name).sort()).toEqual(NAMES);
    for (const t of geoTools) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.description.length).toBeGreaterThan(80);
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
    expect(tool('search_metro_areas').inputSchema.required).toEqual(['q']);
    expect(tool('lookup_postal_code').inputSchema.required).toEqual(['country', 'code']);
    expect(tool('check_ship_to_location').inputSchema.required).toEqual(['address']);
    expect(tool('set_marketplace_policy_management').inputSchema.required).toEqual(['connectionId', 'managed']);
    expect(tool('list_marketplace_policy_options').inputSchema.required).toEqual(['connectionId', 'source']);
  });

  it('route to the /v1 paths', async () => {
    await tool('search_metro_areas').handler({ q: 'New York', limit: 5 });
    await tool('lookup_postal_code').handler({ country: 'GB', code: 'SW1A 1AA' });
    await tool('check_ship_to_location').handler({ presetId: 'p1', address: { country: 'US', zip: '99501' } });
    await tool('list_marketplace_policy_management').handler({});
    await tool('set_marketplace_policy_management').handler({
      connectionId: 'c 1',
      managed: true,
      idempotencyKey: 'k-1',
    });
    await tool('list_marketplace_policy_options').handler({ connectionId: 'c 1', source: 'delivery-methods' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/reference/metros', query: { q: 'New York', limit: 5 } },
      { verb: 'GET', path: '/v1/reference/postal/GB/SW1A%201AA', query: undefined },
      {
        verb: 'POST',
        path: '/v1/geo/location-check',
        body: { presetId: 'p1', address: { country: 'US', zip: '99501' } },
        key: undefined,
      },
      { verb: 'GET', path: '/v1/connections/policy-management', query: undefined },
      { verb: 'PUT', path: '/v1/connections/policy-management/c%201', body: { managed: true }, key: 'k-1' },
      { verb: 'GET', path: '/v1/connections/policy-management/c%201/options/delivery-methods', query: undefined },
    ]);
  });

  it('the policy-preset tools document locationRules with an example', () => {
    for (const name of ['create_policy_preset', 'update_policy_preset']) {
      const t = policyPresetsTools.find((x) => x.name === name)!;
      const policy = (t.inputSchema.properties.policy as { description: string }).description;
      expect(policy, name).toContain('locationRules');
      expect(policy, name).toMatch(/\{ version: 1, include: \[/);
      expect(policy, name).toContain('check_ship_to_location');
    }
  });
});
