/**
 * Word alert MCP tools (feature word-alert): described, store-scoped (storefrontId travels as X-Storefront-Id
 * through storeGet / storeSend), routed to /v1/listing-word-rules and /v1/listings/word-check, the id in the path
 * and the idempotency key out of the body.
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

const { listingWordRulesTools } = await import('../tools/listing-word-rules.js');
const tool = (name: string) => listingWordRulesTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('word alert tools', () => {
  it('are list, check, add, update and delete, every argument described', () => {
    expect(listingWordRulesTools.map((t) => t.name).sort()).toEqual([
      'add_listing_word_rule',
      'check_listing_words',
      'delete_listing_word_rule',
      'list_listing_word_rules',
      'update_listing_word_rule',
    ]);
    for (const t of listingWordRulesTools) {
      expect(t.description.length).toBeGreaterThan(60);
      expect(t.inputSchema.properties).toHaveProperty('storefrontId');
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
  });

  it('route to /v1', async () => {
    await tool('list_listing_word_rules').handler({ storefrontId: 's1' });
    await tool('check_listing_words').handler({ title: 'Replica', platforms: ['ebay'] });
    await tool('add_listing_word_rule').handler({ pattern: 'dupe', idempotencyKey: 'k1' });
    await tool('update_listing_word_rule').handler({ id: 'default:fake', enabled: false });
    await tool('delete_listing_word_rule').handler({ id: 'r1', storefrontId: 's1' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/listing-word-rules', args: { storefrontId: 's1' } },
      { verb: 'POST', path: '/v1/listings/word-check', args: { title: 'Replica', platforms: ['ebay'] }, key: undefined },
      { verb: 'POST', path: '/v1/listing-word-rules', args: { pattern: 'dupe' }, key: 'k1' },
      { verb: 'PATCH', path: '/v1/listing-word-rules/default%3Afake', args: { enabled: false }, key: undefined },
      { verb: 'DELETE', path: '/v1/listing-word-rules/r1', args: { storefrontId: 's1' }, key: undefined },
    ]);
  });
});
