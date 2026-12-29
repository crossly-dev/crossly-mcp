/**
 * The `directory` toolset: what the hosted endpoint serves when the client names none (a bare https://crossly.net/mcp,
 * the URL Anthropic's Connectors Directory lists). It is `core` trimmed to what a seller asks an assistant for
 * (listings and crossposting, inventory, orders, offers, messages, sales, analytics) and filtered so every tool passes
 * the directory's review criteria (https://claude.com/docs/connectors/building/review-criteria):
 *
 *   - no tool that mixes reads and writes: a tool whose HTTP method cannot be told from one route (an action-switch
 *     tool, or a handler calling a helper) is left out unless it was read and classified read-only by hand;
 *   - no tool that moves money (refunds, label purchases, paying with Funding, anything that CHARGES): connectors that
 *     transfer money are not accepted (annotations.ts movesMoney, the same rule that makes a write destructive);
 *   - no AI image generation (annotations.ts generatesImages).
 *
 * Every tool stays reachable: `?toolsets=core`, `?toolsets=all` or any named toolset serves exactly what it did.
 * `__tests__/annotations.test.ts` holds the default to these rules and caps its size.
 *
 * The directory also limits how large the list may be (120 KB). Three things keep the default inside that limit: the
 * rarely used tools named in LEFT_OUT_NAMES / LEFT_OUT_PATTERNS below are not in it, the hosted endpoint serves it
 * through compact.ts (long descriptions cut at a sentence end, deep schemas flattened), and directory-text.ts holds a
 * hand-written short text for the tools and arguments whose full text was long.
 *
 * The directory also requires a tool whose answer is written by another company's AI model to say so and name the
 * company: ai-disclosure.ts adds that sentence to those tools in every toolset.
 */
import { MANUAL_ANNOTATIONS, MONEY_OR_IRREVERSIBLE, toolHints, toolMethod } from './annotations.js';
import { accountsTools } from './tools/accounts.js';
import { analyticsTools } from './tools/analytics.js';
import { canonicalCategoryTools } from './tools/canonical-categories.js';
import { connectionHealthTools } from './tools/connection-health.js';
import { conversationsTools } from './tools/conversations.js';
import { delistOutcomesTools } from './tools/delist-outcomes.js';
import { importsTools } from './tools/imports.js';
import { inboxTools } from './tools/inbox.js';
import { inventoryTools } from './tools/inventory.js';
import { inventoryLocationTools } from './tools/inventory-locations.js';
import { listingDefaultsTools } from './tools/listing-defaults.js';
import { listingIssuesTools } from './tools/listing-issues.js';
import { listingScheduleTools } from './tools/listing-schedule.js';
import { listingsTools } from './tools/listings.js';
import { magicTools } from './tools/magic.js';
import { marketplaceCatalogTools } from './tools/marketplace-catalog.js';
import { offersTools } from './tools/offers.js';
import { ordersTools } from './tools/orders.js';
import { referenceTools } from './tools/reference.js';
import { returnsTools } from './tools/returns.js';
import { salesTools } from './tools/sales.js';
import { searchTools } from './tools/search.js';
import { stockAdjustmentsTools } from './tools/stock-adjustments.js';
import { taxonomyTools } from './tools/taxonomy.js';
import { templatesTools } from './tools/templates.js';
import type { ToolDef } from './tools/types.js';

/**
 * The domains of `core` the default keeps, by toolset. Left out on purpose: the ops-heavy domains (production,
 * restock, books and mileage, email connections and events, detection rules and event policies, CRM integrations,
 * channel inventory, grading, sourcing), bulk batches, field and price rules, offer rules, and the action log. Also
 * left out: customers (buyer profiles: minimal data, and customers:* is not a default MCP scope) and policy presets
 * (policy-presets:* is not a default MCP scope either), so the default's tools work with the scopes a client asks
 * for by default (MCP_DEFAULT_SCOPES, api-kit mcp-scopes.ts).
 */
const DIRECTORY_DOMAINS: readonly (readonly ToolDef[])[] = [
  // listings and crossposting
  listingsTools,
  importsTools,
  magicTools,
  searchTools,
  templatesTools,
  listingDefaultsTools,
  listingIssuesTools,
  listingScheduleTools,
  delistOutcomesTools,
  // inventory
  inventoryTools,
  inventoryLocationTools,
  stockAdjustmentsTools,
  // orders, offers, sales
  ordersTools,
  returnsTools,
  salesTools,
  offersTools,
  // marketplaces: connected accounts and the category / reference lookups crossposting needs
  accountsTools,
  marketplaceCatalogTools,
  canonicalCategoryTools,
  referenceTools,
  taxonomyTools,
  connectionHealthTools,
  // messages
  conversationsTools,
  inboxTools,
  // analytics
  analyticsTools,
];

/** Name words of a write that moves money: pays, refunds, buys (a label included), bids, funds or withdraws. */
const MONEY_WORDS = new Set([
  'bid',
  'buy',
  'buyout',
  'cashout',
  'charge',
  'fund',
  'pay',
  'payout',
  'payouts',
  'purchase',
  'refund',
  'tip',
  'transfer',
  'withdraw',
]);

/**
 * Whether a write moves money: the same name and description rule that makes a write destructive, narrowed to money
 * (a name word in MONEY_WORDS, a label bought, generated or voided, or a description that says it CHARGES, spends or
 * costs money, or charges the saved card). Reads never move money, whatever their description says about charges.
 */
export function movesMoney(tool: Pick<ToolDef, 'name' | 'description' | 'operation' | 'handler'>): boolean {
  if (toolHints(tool).readOnlyHint) return false;
  const words = tool.name.split(/[_-]/);
  if (words.some((w) => MONEY_WORDS.has(w))) return true;
  // A label bought, generated or voided (a void refunds its charge to the shipping wallet).
  if (words.includes('label') && words.some((w) => w === 'generate' || w === 'create' || w === 'void')) return true;
  return (
    MONEY_OR_IRREVERSIBLE[0]!.test(tool.description) ||
    /\bspends? (?:real )?money\b|\bmoves money\b|\breal money\b|\bcosts? money\b|\bcharged (?:on|to) the saved card\b/i.test(
      tool.description,
    )
  );
}

/**
 * Whether a tool generates images with an AI model, or configures the model that does (the Connectors Directory does
 * not accept AI media generation).
 */
export function generatesImages(tool: Pick<ToolDef, 'name' | 'description'>): boolean {
  const words = tool.name.split(/[_-]/);
  const imageWords = ['generate', 'prompt', 'render', 'provider'];
  if (words.includes('image') && words.some((w) => imageWords.includes(w))) return true;
  if (words.includes('try') && words.includes('on')) return true; // AI virtual try-on
  return /\bgenerates? (?:an? |the )?(?:AI |product |listing )?(?:image|photo|picture)s?\b/i.test(tool.description);
}

/** Why a tool is not directory-safe, or null when it is. */
export function directoryExclusion(tool: ToolDef): 'mixed_read_write' | 'moves_money' | 'generates_images' | null {
  if (toolMethod(tool) === null && MANUAL_ANNOTATIONS[tool.name]?.readOnlyHint !== true) return 'mixed_read_write';
  if (movesMoney(tool)) return 'moves_money';
  if (generatesImages(tool)) return 'generates_images';
  return null;
}

/**
 * Tools of the kept domains the default still leaves out, so the whole list fits the directory's size limit (at most
 * 300 tools totalling under 120 KB; `__tests__/directory-size.test.ts` holds the list under 118 KB). These are the
 * ones a seller rarely asks an assistant for. All of them stay in their named toolsets (`?toolsets=`).
 */
const LEFT_OUT_NAMES = new Set([
  // templates and listing defaults
  'list_templates',
  'get_template',
  'suggest_template',
  'create_template',
  'update_template',
  'delete_template',
  'share_template',
  'revoke_template_share',
  'import_templates',
  'apply_template_bulk',
  'render_template',
  'get_listing_defaults',
  'update_listing_defaults',
  // connecting and disconnecting marketplaces and mailboxes (done in the app, with its sign-in screens)
  'add_platform_account',
  'remove_platform_account',
  'connect_platform',
  'disconnect_platform',
  'disconnect_oauth_connection',
  'connect_cardnexus',
  'set_history_import_window',
  'oauth_init_url',
  'imap_create',
  'imap_update',
  'imap_delete',
  'imap_test',
  'update_platform_preferences',
  // one-marketplace or app-screen helpers
  'bump_listings',
  'share_listings_to_party',
  'follow_back_followers',
  'like_back_likers',
  'extension_online',
  'read_scale',
  'message_triage',
  'parse_listings_query',
  'list_by_ids',
  'order_pull_platform_label',
  'import_order_history',
  'stockx_catalog',
  'get_automation_catalog',
  'search_ebay_charities',
  'get_ebay_variations',
  'resolve_ebay_variations',

  // ── Moved out on 2026-12-28 (the directory's limit is 120 KB for the whole list; see the docblock above) ──
  // analytics: the deep-dive reports. The default keeps the overview, summary, today, timeseries, by-platform,
  // per-item P&L, listing performance and the marketplace comparison.
  'get_niche_analytics',
  'get_niche_detail',
  'compare_listings',
  'analytics_offers',
  'get_inventory_analytics',
  'get_marketplace_analytics', // one row of compare_marketplaces in depth
  'get_analytics_dashboard', // the app's home screen payload: the overview answers the same question
  'get_analytics_bookkeeping',
  'get_insights_by_platform', // a fixed 90-day slice of compare_marketplaces
  'analytics_automation_impact',
  'get_marketplace_fit',
  'get_item_analytics', // one listing in depth: list_item_performance has its row
  // history and limit reads a seller rarely asks an assistant for
  'get_platform_limits',
  'get_inventory_activity',
  'list_stock_adjustments',
  'order_correct_tracking',
  // single-field value lookups: the category aspects tools return the same values with the field they belong to
  'search_styles',
  'search_patterns',
  'search_departments',
  'search_genders',
  'search_types',
  'search_size_systems',
  'list_categories', // the old two-level tree: search_crossly_categories is the one a listing takes
  'list_countries',
  // warehouse layout upkeep
  'list_locations',
  'get_location_contents',
  'create_location',
  'update_location',
  'archive_location',
  'move_items',
  // a second tool for something another default tool already does
  'conversation_offer_action', // respond_to_offer
  'conversation_messages', // get_conversation
  'inbox_unread_count', // inbox_counts
  'list_buyer_conversations', // list_conversations
  'get_buyer_conversation_messages', // get_conversation
  'reply_to_buyer_conversation', // reply_to_conversation
  // rare moderation and repair actions
  'conversation_report',
  'conversation_block_buyer',
  'order_dispute',
  'order_link_listing',
  'listing_list_discrepancies',
  'listing_resolve_discrepancy',
  'combine_duplicate_listings',
  'merge_listings',
  'merge_inventory_items',
  'set_listing_site_price',
  // helpers of tools that are not in the default (buying a label, refunding), and one-marketplace order chat
  'order_rates',
  'get_order_shipping_protection',
  'get_suggested_parcel',
  'get_order_refund_options',
  'get_return_refund_quote',
  'get_return_back_to_selling',
  'send_return_label',
  'accept_return_request', // it buys a return label, which the seller pays for
  'order_chat_list',
  'order_chat_send',
]);

const LEFT_OUT_PATTERNS: readonly RegExp[] = [
  /(^|_)bulk(_|$)/, // batch operations
  /_csv(_|$)/, // spreadsheet import and export
  /canned_response/, // saved replies
  /experiment|benchmark|^goals_/, // experiments, goals, benchmarks
  /^order_platform_label_|^order_whatnot_|^orders_ship_groups_/, // marketplace label screens
  /print|pick_list|pack_scan|packing_slip/, // packing station
  /_tags?$|^(?:rename|delete)_listing_tag$|inventory_labels?/, // tag and label upkeep
  /ai_detection|photo_cleanup|cleanup_listing_photos|revert_listing_photo/, // photo upkeep
  /_ids$|_facets$|sku_exists$/, // list plumbing of the app's own screens
];

/** Whether a tool of a kept domain is left out of the default for size (see LEFT_OUT_NAMES). */
export function leftOutOfDirectory(name: string): boolean {
  return LEFT_OUT_NAMES.has(name) || LEFT_OUT_PATTERNS.some((p) => p.test(name));
}

let cached: ToolDef[] | null = null;

/** The tools of the `directory` toolset, in domain order. */
export function directoryTools(): ToolDef[] {
  cached ??= DIRECTORY_DOMAINS.flat().filter((t) => directoryExclusion(t) === null && !leftOutOfDirectory(t.name));
  return cached;
}
