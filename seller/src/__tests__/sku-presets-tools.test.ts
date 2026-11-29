/**
 * SKU preset MCP tools (spec LD): each with a described schema, each routed to its /v1 path, and every one
 * store-scoped (storefrontId travels as X-Storefront-Id through storeGet / storeSend, never in the body).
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

const { skuPresetTools } = await import('../tools/sku-presets.js');
const tool = (name: string) => skuPresetTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('sku preset tools', () => {
  it('are the seven named tools, described, each taking storefrontId', () => {
    expect(skuPresetTools.map((t) => t.name).sort()).toEqual([
      'create_sku_preset',
      'delete_sku_preset',
      'generate_sku',
      'get_sku_preset',
      'list_sku_presets',
      'set_default_sku_preset',
      'update_sku_preset',
    ]);
    for (const t of skuPresetTools) {
      expect(t.description.length).toBeGreaterThan(60);
      expect(t.inputSchema.properties).toHaveProperty('storefrontId');
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
  });

  it('route to /v1/sku-presets', async () => {
    await tool('list_sku_presets').handler({ storefrontId: 's1' });
    await tool('get_sku_preset').handler({ id: 'p1', storefrontId: 's1' });
    await tool('create_sku_preset').handler({ name: 'Shoes', template: '{brand}', idempotencyKey: 'k1', storefrontId: 's1' });
    await tool('update_sku_preset').handler({ id: 'p1', name: 'Sneakers' });
    await tool('delete_sku_preset').handler({ id: 'p1' });
    await tool('set_default_sku_preset').handler({ presetId: null });
    await tool('generate_sku').handler({ presetId: 'p1', fields: { brand: 'Nike' } });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/sku-presets', args: { storefrontId: 's1' } },
      { verb: 'GET', path: '/v1/sku-presets/p1', args: { storefrontId: 's1' } },
      { verb: 'POST', path: '/v1/sku-presets', args: { name: 'Shoes', template: '{brand}', storefrontId: 's1' }, key: 'k1' },
      { verb: 'PATCH', path: '/v1/sku-presets/p1', args: { name: 'Sneakers' }, key: undefined },
      { verb: 'DELETE', path: '/v1/sku-presets/p1', args: {}, key: undefined },
      { verb: 'PUT', path: '/v1/sku-presets/default', args: { presetId: null }, key: undefined },
      { verb: 'POST', path: '/v1/sku-presets/preview', args: { presetId: 'p1', fields: { brand: 'Nike' } }, key: undefined },
    ]);
  });
});
