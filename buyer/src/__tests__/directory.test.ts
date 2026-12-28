/**
 * The hosted default (`directory`, src/directory.ts) and the toolsets around it (src/toolsets.ts): the list a bare
 * https://crossly.net/shop/mcp serves is pinned by name, moves no money, commits the buyer to nothing, and passes
 * the directory reviews' rules (explicit hints, one operation per tool, plain wording).
 */
import { describe, expect, it } from 'vitest';

import { listedTool, toolAnnotations } from '../annotations.js';
import { DIRECTORY_WRITES, directoryExclusion, directoryTools } from '../directory.js';
import { ALL_TOOLS, TOOL_INDEX } from '../registry.js';
import { selectTools, TOOLSET_GROUPS, TOOLSET_NAMES, UnknownToolsetError } from '../toolsets.js';

/** The default, in the order it is listed. Changing it is a product decision: edit this list on purpose. */
const DEFAULT_TOOLS = [
  // the shopper's own account, cart and wishlists
  'get_my_shopping_profile',
  'list_my_purchases',
  'get_my_cashback',
  'get_my_cart',
  'add_to_my_cart',
  'quote_my_cart',
  'list_my_wishlists',
  'get_my_wishlist_items',
  'create_my_wishlist',
  'add_to_my_wishlist',
  // the catalog, its sellers and saved searches
  'search_catalog',
  'get_catalog_listing',
  'get_seller_trust',
  'check_listing_availability',
  'get_listing_shipping',
  'quote_landed_cost',
  'get_catalog_facets',
  'get_fx_rates',
  'list_buyer_monitors',
  'get_buyer_monitor_matches',
  'browse_store_listings',
  'browse_catalog',
  'search_sellers',
  'get_listing_sold_history',
  'find_cheapest_anywhere',
  // offers, auctions and orders, read only
  'list_my_offers',
  'list_my_auctions',
  'get_buyer_badges',
  'get_order_options',
  'export_my_orders',
  // credit, perks and loyalty, read only
  'list_my_gift_cards',
  'get_gift_card_credit',
  'list_my_wallet_perks',
  'list_my_store_credit',
  'list_my_loyalty_clubs',
  'get_seller_loyalty_club',
  'list_my_loyalty_points',
  'list_loyalty_rewards_shelf',
  // events, drops and appointments, read only
  'list_events',
  'get_event',
  'get_my_drop_entry',
  'list_my_appointments',
];

/** Tools that pay, commit the buyer, or change or delete something: none may be in the default. */
const NEVER_IN_THE_DEFAULT = [
  'offer_on_listing',
  'answer_my_offer',
  'instant_offers',
  'act_on_order',
  'act_on_case',
  'return_purchase',
  'request_buyback',
  'redeem_gift_card',
  'redeem_loyalty_reward',
  'accept_wholesale_quote',
  'request_wholesale_quote',
  'get_invoice_pay_link',
  'decide_spend_approval',
  'card_breaks',
  'usdc_checkout',
  'join_drop',
  'rsvp_event',
  'cancel_my_appointment',
  'remove_from_my_cart',
  'delete_buyer_monitor',
  'set_my_default_card',
  'list_my_saved_cards',
  'act_on_agent_option',
  'get_my_instant_exit_quote',
];

const names = (tools: readonly { name: string }[]) => tools.map((t) => t.name);

describe('the hosted default (directory)', () => {
  const { toolsets, tools } = selectTools(undefined);

  it('is exactly the pinned list', () => {
    expect(toolsets).toEqual(['directory']);
    expect(names(tools)).toEqual(DEFAULT_TOOLS);
    expect(names(directoryTools())).toEqual(DEFAULT_TOOLS);
    expect(names(selectTools('').tools)).toEqual(DEFAULT_TOOLS);
  });

  it('writes nothing but the four cart and wishlist additions, and none of them is destructive', () => {
    const writes = tools.filter((t) => !toolAnnotations(t).readOnlyHint);
    expect(names(writes).sort()).toEqual([...DIRECTORY_WRITES].sort());
    for (const t of writes) expect(toolAnnotations(t).destructiveHint, t.name).toBe(false);
    for (const name of DIRECTORY_WRITES) expect(TOOL_INDEX.has(name), name).toBe(true);
  });

  it('has no tool that moves money, commits the buyer, or changes or deletes something', () => {
    const served = new Set(names(tools));
    for (const name of NEVER_IN_THE_DEFAULT) {
      expect(TOOL_INDEX.has(name), `${name} is not a tool any more: update this list`).toBe(true);
      expect(served.has(name), name).toBe(false);
    }
    for (const t of tools) {
      expect(t.name, t.name).not.toMatch(
        /(^|_)(accept|bid|buy|cancel|checkout|delete|offer|pay|purchase|redeem|remove|return|tip|topup|withdraw)(_|$)/,
      );
      expect(toolAnnotations(t).destructiveHint, t.name).toBe(false);
    }
  });

  it('every tool passes directoryExclusion: one operation, verb first', () => {
    expect(tools.filter((t) => directoryExclusion(t) !== null).map((t) => t.name)).toEqual([]);
    for (const t of tools) {
      expect(Object.keys(t.inputSchema.properties), t.name).not.toContain('action');
      expect(t.name, t.name).toMatch(/^(get|list|search|browse|check|find|quote|export|add|create)_/);
    }
    expect(directoryExclusion(TOOL_INDEX.get('answer_my_offer')!)).toBe('several_operations');
    expect(directoryExclusion(TOOL_INDEX.get('get_my_cases')!)).toBe('several_operations');
    expect(directoryExclusion(TOOL_INDEX.get('usdc_checkout')!)).toBe('commits_the_buyer');
    expect(directoryExclusion(TOOL_INDEX.get('offer_on_listing')!)).toBe('changes_data');
    expect(directoryExclusion(TOOL_INDEX.get('list_my_saved_cards')!)).toBe('left_out');
  });

  it('every tool is titled and carries the three hints as booleans', () => {
    for (const t of tools.map(listedTool)) {
      expect(t.title, t.name).toBeTruthy();
      expect(t.annotations.title, t.name).toBe(t.title);
      for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint'] as const) {
        expect(typeof t.annotations[hint], `${t.name}.${hint}`).toBe('boolean');
      }
    }
    expect(listedTool(TOOL_INDEX.get('get_fx_rates')!).title).toBe('Get FX rates');
  });

  it('never says how an account is connected (no cookie, extension, session, sign-in, login or password wording)', () => {
    const HOW =
      /\b(cookies?|extensions?|sessions?|sign(?:ed|ing|s)?[- ]?in|log(?:ged|ging|s)?[- ]?in|logins?|passwords?)\b/i;
    const hits = tools
      .map(listedTool)
      .filter((t) => HOW.test(JSON.stringify([t.name, t.title, t.description, t.inputSchema])));
    expect(hits.map((t) => t.name)).toEqual([]);
    expect(HOW.test('Works with a browser extension session.')).toBe(true);
    expect(HOW.test('The connection type of the account.')).toBe(false);
  });
});

describe('toolsets', () => {
  it('file every tool of the registry under exactly one toolset', () => {
    const filed = TOOLSET_NAMES.flatMap((t) => TOOLSET_GROUPS[t].flat());
    expect(filed).toHaveLength(ALL_TOOLS.length);
    expect(new Set(names(filed))).toEqual(new Set(names(ALL_TOOLS)));
  });

  it('serve the wider lists only when asked: core, all, a named toolset, directory plus one', () => {
    expect(names(selectTools('all').tools).sort()).toEqual(names(ALL_TOOLS).sort());
    const core = selectTools('core');
    expect(core.toolsets).toEqual(['shopping']);
    expect(names(core.tools)).toContain('offer_on_listing');
    expect(names(core.tools)).not.toContain('get_my_vault_worth');
    expect(names(selectTools(' Vault ').tools)).toContain('get_my_vault_worth');
    const plus = selectTools('directory,home');
    expect(plus.toolsets).toEqual(['directory', 'home']);
    expect(names(plus.tools).slice(0, DEFAULT_TOOLS.length)).toEqual(DEFAULT_TOOLS);
    expect(names(plus.tools)).toContain('get_my_home');
  });

  it('refuse a name that is not a toolset', () => {
    expect(() => selectTools('shopping,nope')).toThrow(UnknownToolsetError);
  });
});
