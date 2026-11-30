/**
 * Tools on their way out of this server, for ONE release.
 *
 * ── BUYER TOOLS MOVED TO @crossly/buyer-mcp ──────────────────────────
 * Buyer-principal endpoints (`/v1/buyer/*`, a BUYER token) had two homes: the
 * buyer tools here and `@crossly/buyer-mcp`. That server is now the single
 * home. Every buyer tool below exists there under the name on the right, and
 * the copy here is marked deprecated and is removed in the next release.
 *
 * What did NOT move: the buyer tools that can spend money (`buy_listing`,
 * `bid_on_auction`, `manage_auction_bid`, `get/set_buyer_checkout_controls`,
 * `tip_seller`, `purchase_gift_card`, `packs`, `layaways`, `rentals`,
 * `subscriptions`, `split_purchase`, `hunts`, `group_buy`, `market_orders`,
 * `vault`, `purchase_extras`). `@crossly/buyer-mcp` guarantees it never spends
 * (its registry.test.ts), so those stay here, undeprecated, until that is
 * decided on purpose. `shop_the_look` also stays: its `set` action is a seller
 * write; buyer-mcp has the read as `get_shop_the_look`.
 *
 * ── RENAMED TOOLS ────────────────────────────────────────────────────
 * A host that loads both servers saw 22 tool names defined in both, each on a
 * DIFFERENT endpoint (`get_my_home` here was /v1/homes/mine, there the buyer
 * home). The copies here were renamed; the old name stays one release as a
 * deprecated alias (`deprecatedAliases`). registry.test.ts fails any name that
 * both servers define unless the copy here is deprecated.
 *
 * This module lives outside src/tools on purpose: the CLI generator reads every
 * file there for `name:` literals.
 */
import type { ToolDef } from './tools/types.js';

/** seller tool name → the buyer-mcp tool that replaces it. */
export const MOVED_TO_BUYER_MCP: Readonly<Record<string, string>> = {
  // buyer.ts (catalogue and monitors)
  search_catalog: 'search_catalog',
  get_catalog_listing: 'get_catalog_listing',
  get_seller_trust: 'get_seller_trust',
  check_listing_availability: 'check_listing_availability',
  get_listing_shipping: 'get_listing_shipping',
  quote_landed_cost: 'quote_landed_cost',
  get_catalog_facets: 'get_catalog_facets',
  get_fx_rates: 'get_fx_rates',
  list_buyer_monitors: 'list_buyer_monitors',
  create_buyer_monitor: 'create_buyer_monitor',
  get_buyer_monitor_matches: 'get_buyer_monitor_matches',
  update_buyer_monitor: 'update_buyer_monitor',
  delete_buyer_monitor: 'delete_buyer_monitor',
  // buyer-commerce.ts
  list_my_offers: 'list_my_offers',
  answer_my_offer: 'answer_my_offer',
  list_my_auctions: 'list_my_auctions',
  get_auction_activity: 'get_auction_activity',
  get_buyer_badges: 'get_buyer_badges',
  // buyer-creation-reviews.ts
  get_creations_to_review: 'get_creations_to_review',
  get_creation_page: 'get_creation_page',
  review_creation: 'review_creation',
  remove_creation_review: 'remove_creation_review',
  // buyer-gift-cards.ts
  list_my_gift_cards: 'list_my_gift_cards',
  get_gift_card_credit: 'get_gift_card_credit',
  redeem_gift_card: 'redeem_gift_card',
  // buyer-lists.ts
  saved_for_later: 'saved_for_later',
  combined_total_requests: 'combined_total_requests',
  manage_wishlist: 'manage_wishlist',
  clear_recently_viewed: 'clear_recently_viewed',
  followed_sellers: 'followed_sellers',
  browse_catalog: 'browse_catalog',
  search_sellers: 'search_sellers',
  get_listing_sold_history: 'get_listing_sold_history',
  // buyer-live.ts
  find_cheapest_anywhere: 'find_cheapest_anywhere',
  identify_item: 'identify_item',
  scan_item: 'scan_item',
  start_scan_session: 'start_scan_session',
  end_scan_session: 'end_scan_session',
  list_scan_sessions: 'list_scan_sessions',
  get_scan_session: 'get_scan_session',
  start_lockon: 'start_lockon',
  observe_lockon: 'observe_lockon',
  confirm_lockon: 'confirm_lockon',
  // buyer-orders.ts
  get_order_options: 'get_order_options',
  act_on_order: 'act_on_order',
  export_my_orders: 'export_my_orders',
  report_seller: 'report_seller',
  report_store: 'report_store',
  get_my_cases: 'get_my_cases',
  act_on_case: 'act_on_case',
  get_my_feedback: 'get_my_feedback',
  leave_feedback: 'leave_feedback',
  revise_feedback: 'revise_feedback',
  // buyer-w7.ts
  usdc_checkout: 'usdc_checkout',
  try_on: 'try_on',
  protection_plans: 'protection_plans',
  listing_audio_summary: 'listing_audio_summary',
  // buyer-wave3.ts
  price_guarantee: 'price_guarantee',
  video_requests: 'video_requests',
  gift_registries: 'gift_registries',
  size_memory: 'size_memory',
  // buyer-xmarket-extras.ts
  fit_garments: 'fit_garments',
  card_breaks: 'card_breaks',
  together_room: 'together_room',
  discover_more: 'discover_more',
  delivery_info: 'delivery_info',
  // buyer-xmarket.ts
  gift_finder: 'gift_finder',
  listing_insight: 'listing_insight',
  return_purchase: 'return_purchase',
  request_buyback: 'request_buyback',
  shop_together: 'shop_together',
  cart_optimizer: 'cart_optimizer',
  instant_offers: 'instant_offers',
  collection_sets: 'collection_sets',
  // drops.ts, seller-events.ts, live-shows.ts, wholesale-drops.ts: the buyer side only
  join_drop: 'join_drop',
  leave_drop: 'leave_drop',
  get_my_drop_entry: 'get_my_drop_entry',
  list_events: 'list_events',
  get_event: 'get_event',
  rsvp_event: 'rsvp_event',
  cancel_event_rsvp: 'cancel_event_rsvp',
  live_show_buyer: 'live_show_buyer',
  buyer_trade_drops: 'buyer_trade_drops',
  buyer_trade_drop: 'buyer_trade_drop',
  buyer_prebooks: 'buyer_prebooks',
  // friends-boards-clubs.ts: the buyer tools
  shop_with_friends: 'shop_with_friends',
  outfit_boards: 'outfit_boards',
  loyalty_clubs: 'loyalty_clubs',
  // passports.ts: buyer-mcp already had it, split into a read and a claim
  product_passport: 'get_product_passport / claim_product_passport',
};

export const DEPRECATED_PREFIX = 'DEPRECATED';

/** The description a moved tool carries here for its last release. */
export function movedDescription(replacement: string, description: string): string {
  return (
    `${DEPRECATED_PREFIX}: moved to @crossly/buyer-mcp as \`${replacement}\` (it takes CROSSLY_BUYER_TOKEN); ` +
    `removed from this server in the next release. ${description}`
  );
}

/**
 * Mark the moved buyer tools deprecated, IN PLACE.
 *
 * In place, not copied: registry.test.ts checks every exported tool array
 * reached ALL_TOOLS by object identity, and the CLI dispatches the same
 * objects. Idempotent, so a second call (another importer) adds nothing.
 */
export function markMovedToBuyerMcp(tools: ToolDef[]): ToolDef[] {
  for (const tool of tools) {
    const replacement = MOVED_TO_BUYER_MCP[tool.name];
    if (replacement && !tool.description.startsWith(DEPRECATED_PREFIX)) {
      tool.description = movedDescription(replacement, tool.description);
    }
  }
  return tools;
}

/** An old tool name kept for one release after a rename. */
export interface DeprecatedAlias {
  /** The old name, still callable. Written as a literal so the CLI generator sees it. */
  name: string;
  /** The tool's name now; it must be in the same array. */
  replacedBy: string;
}

/**
 * One alias tool per entry: the renamed tool's schema and handler under its old
 * name, with a description that says so. Append the result to the array that
 * holds the renamed tool, so the CLI keeps the old command in the same group.
 */
export function deprecatedAliases(tools: readonly ToolDef[], aliases: readonly DeprecatedAlias[]): ToolDef[] {
  return aliases.map((alias) => {
    const target = tools.find((t) => t.name === alias.replacedBy);
    if (!target) throw new Error(`deprecated alias ${alias.name}: no tool named ${alias.replacedBy}`);
    return {
      ...target,
      name: alias.name,
      description:
        `${DEPRECATED_PREFIX}: renamed to \`${alias.replacedBy}\`; this old name is removed in the next release ` +
        `(@crossly/buyer-mcp defines \`${alias.name}\` for the buyer API). ${target.description}`,
    };
  });
}
