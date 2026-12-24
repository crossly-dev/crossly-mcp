/** Price history tools: the v1 calls they make, cents pass-through, and the unique names. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);
const rec = (verb: string) =>
  vi.fn(async (path: string, arg?: unknown) => {
    calls.push({ verb, path, arg });
    return {};
  });

vi.mock('../api.js', () => ({
  apiGet: rec('GET'),
  apiPost: rec('POST'),
  apiPatch: rec('PATCH'),
  apiPut: rec('PUT'),
  apiDelete: rec('DELETE'),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { priceHistoryTools } = await import('../tools/price-history.js');
const tool = (name: string) => priceHistoryTools.find((t) => t.name === name)!;
const ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  calls.length = 0;
});

describe('price history tools', () => {
  it('exposes the watch, list, deals, finder and compare tools, each closed to unknown arguments', () => {
    expect(priceHistoryTools.map((t) => t.name).sort()).toEqual(
      [
        'price_list_create',
        'price_list_delete',
        'price_list_rename',
        'price_list_watch_remove',
        'price_list_watches_add',
        'price_lists_list',
        'price_watches_export',
        'price_watches_import',
        'price_history_get',
        'price_match_decide',
        'price_matches_list',
        'price_rule_delete',
        'price_rule_save',
        'price_rules_list',
        'price_watch_add',
        'price_watch_remove',
        'price_watch_update',
        'price_watches_list',
        'price_deals_list',
        'price_products_search',
        'price_compare',
        'price_depth_get',
        'price_offers_get',
        'price_facts_get',
        'price_seller_get',
        'price_seller_products',
        'price_facts_lookup',
        'price_depth_export',
        'price_store_fields',
        'price_brand_get',
        'price_brands_list',
        'price_categories_list',
        'price_category_get',
        'price_category_ranks_get',
        'price_storefront_get',
      ].sort(),
    );
    for (const t of priceHistoryTools) {
      expect(t.inputSchema.additionalProperties).toBe(false);
      expect(t.description).toMatch(/cents|own|seller/i);
    }
  });

  it('looks up a listing draft and exports depth with only the given arguments', async () => {
    await tool('price_facts_lookup').handler({ mpn: 'X1', brand: 'Sony' });
    await tool('price_depth_export').handler({ format: 'ndjson' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/price-history/facts/lookup', arg: { mpn: 'X1', brand: 'Sony' } },
      { verb: 'GET', path: '/v1/price-lists/export-depth', arg: { format: 'ndjson' } },
    ]);
  });

  it('reads history with only the options given', async () => {
    await tool('price_history_get').handler({ key: 'gtin:1', days: 30, include: 'insights' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/price-history', arg: { key: 'gtin:1', days: 30, include: 'insights' } },
    ]);
  });

  it('adds and updates a watch with cents untouched', async () => {
    await tool('price_watch_add').handler({ key: 'gtin:1', targetPriceCents: 1999 });
    await tool('price_watch_update').handler({ watchId: ID, note: null });
    expect(calls[0]).toMatchObject({
      verb: 'POST',
      path: '/v1/price-watches',
      arg: { key: 'gtin:1', targetPriceCents: 1999 },
    });
    expect(calls[1]).toMatchObject({ verb: 'PATCH', path: `/v1/price-watches/${ID}`, arg: { note: null } });
  });

  it('price_rule_save creates by watchId, updates by ruleId, and needs one of them', async () => {
    await tool('price_rule_save').handler({ watchId: ID, kind: 'price_at_or_below', thresholdCents: 2500 });
    await tool('price_rule_save').handler({ ruleId: ID, active: false });
    expect(calls[0]).toMatchObject({
      verb: 'POST',
      path: `/v1/price-watches/${ID}/rules`,
      arg: { kind: 'price_at_or_below', thresholdCents: 2500 },
    });
    expect(calls[1]).toMatchObject({ verb: 'PATCH', path: `/v1/price-alert-rules/${ID}`, arg: { active: false } });
    await expect(tool('price_rule_save').handler({ kind: 'drop_pct' })).rejects.toThrow(/watchId/);
  });

  it('deletes, lists and decides on the right paths', async () => {
    await tool('price_watch_remove').handler({ watchId: ID });
    await tool('price_rule_delete').handler({ ruleId: ID });
    await tool('price_rules_list').handler({ watchId: ID });
    await tool('price_matches_list').handler({ limit: 5 });
    await tool('price_match_decide').handler({ matchId: ID, decision: 'reject' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      `DELETE /v1/price-watches/${ID}`,
      `DELETE /v1/price-alert-rules/${ID}`,
      `GET /v1/price-watches/${ID}/rules`,
      'GET /v1/price-matches',
      `POST /v1/price-matches/${ID}`,
    ]);
    expect(calls[4]!.arg).toEqual({ decision: 'reject' });
  });
});
