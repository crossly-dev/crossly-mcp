/**
 * The connection-panel tools hit /v1/connections/:accountId/settings/:panelId (+ /actions/:actionId).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PATCH', path, body, key });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
}));

const { connectionPanelsTools } = await import('../tools/connection-panels.js');
const tool = (name: string) => connectionPanelsTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('connection panel tools', () => {
  it('hit the documented /v1 routes', async () => {
    await tool('get_connection_panel').handler({ accountId: 'a1', panelId: 'offer_defaults' });
    await tool('set_connection_panel').handler({ accountId: 'a1', panelId: 'bump_defaults', values: { cadence: 'daily' }, idempotencyKey: 'k1' });
    await tool('run_connection_panel_action').handler({
      accountId: 'c1',
      panelId: 'ebay_offers_and_policies',
      actionId: 'sync_business_policies',
      idempotencyKey: 'k2',
    });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/connections/a1/settings/offer_defaults' },
      { verb: 'PATCH', path: '/v1/connections/a1/settings/bump_defaults', body: { cadence: 'daily' }, key: 'k1' },
      {
        verb: 'POST',
        path: '/v1/connections/c1/settings/ebay_offers_and_policies/actions/sync_business_policies',
        body: {},
        key: 'k2',
      },
    ]);
  });

  it('offers the six panel ids (shared platform-capabilities/settings-panels.ts DEFAULTS_PANEL_IDS)', () => {
    const schema = tool('get_connection_panel').inputSchema.properties as Record<string, { enum?: readonly string[] }>;
    expect([...(schema.panelId!.enum ?? [])].sort()).toEqual([
      'bump_defaults',
      'ebay_offers_and_policies',
      'mercari_smart_pricing',
      'offer_defaults',
      'poshmark_listing_defaults',
      'whatnot_defaults',
    ]);
  });
});
