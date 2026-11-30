/**
 * Listing defaults MCP tools (feature listing-defaults-settings): described, store-scoped (storefrontId travels as
 * X-Storefront-Id through storeGet / storeSend, never in the body), and routed to /v1/listing-defaults.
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

const { listingDefaultsTools } = await import('../tools/listing-defaults.js');
const tool = (name: string) => listingDefaultsTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('listing defaults tools', () => {
  it('are get and update, every argument described, both taking storefrontId', () => {
    expect(listingDefaultsTools.map((t) => t.name).sort()).toEqual(['get_listing_defaults', 'update_listing_defaults']);
    for (const t of listingDefaultsTools) {
      expect(t.description.length).toBeGreaterThan(60);
      expect(t.inputSchema.properties).toHaveProperty('storefrontId');
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
  });

  it('route to /v1/listing-defaults, the idempotency key out of the body', async () => {
    await tool('get_listing_defaults').handler({ storefrontId: 's1' });
    await tool('update_listing_defaults').handler({
      ai: { tone: 'friendly' },
      descriptionFooter: 'Ships next day',
      storefrontId: 's1',
      idempotencyKey: 'k1',
    });
    expect(calls[0]).toEqual({ verb: 'GET', path: '/v1/listing-defaults', args: { storefrontId: 's1' } });
    expect(calls[1]).toEqual({
      verb: 'PUT',
      path: '/v1/listing-defaults',
      args: { ai: { tone: 'friendly' }, descriptionFooter: 'Ships next day', storefrontId: 's1' },
      key: 'k1',
    });
  });
});
