/**
 * MCP tool annotations: a human `title` plus `readOnlyHint` / `destructiveHint` / `idempotentHint` /
 * `openWorldHint`, so a client (Claude, ChatGPT, Cursor, Hermes...) can run reads without a confirmation prompt and
 * ask before anything that changes data or reaches outside Crossly. Anthropic's Connectors Directory requires every
 * tool to carry a `title` and either `readOnlyHint: true` or an explicit `destructiveHint`; OpenAI's ChatGPT app
 * directory requires `readOnlyHint`, `destructiveHint` AND `openWorldHint` as explicit booleans on every tool.
 * `__tests__/annotations.test.ts` holds every tool to both.
 *
 * ── READ-ONLY OR A WRITE ─────────────────────────────────────────────
 *   1. MANUAL_ANNOTATIONS below, by tool name: the tools whose HTTP method cannot be told from their definition
 *      (an action-switch tool that both reads and writes, or a handler that calls a helper), and GETs with a side
 *      effect. Each entry is decided by reading the tool; a new such tool fails the test until it is listed here.
 *   2. Else the HTTP method, from the tool's `operation` (its row in the shared OPERATIONS table: the route's real
 *      method), else from the calls its handler makes (`apiGet` / `storeGet` / `apiPost` / `storeSend('DELETE', ...)`
 *      ...), read from the handler's source text: one kind of call only. GET → read-only; anything else → a write.
 *   3. Else (nothing could tell): a destructive write, the conservative default.
 *
 * ── DESTRUCTIVE (`destructiveHint`) ──────────────────────────────────
 * EVERY write is destructive unless it only ADDS a new record (or computes an answer) and changes nothing that
 * exists. Overwriting, replacing, renaming, re-pricing, adjusting stock, a bulk change, confirming or undoing an
 * event, importing over existing data, changing settings or policies: all destructive (OpenAI reads each as "a
 * material loss or a hard-to-reverse change"). Over-marking only costs a confirmation prompt.
 *   A write is additive (destructiveHint false) when ALL of:
 *     - its name's verb is in ADDITIVE_VERBS (create, add, log, duplicate...) or NON_MUTATING_VERBS (preview, quote,
 *       estimate, simulate, check, test, export...). The verb is the first word of the name (after a leading
 *       `bulk`), or the last word of a noun-first name (`order_platform_label_quote`, `imap_create`);
 *     - no word of the name is in DESTRUCTIVE_WORDS (delete, cancel, send, publish...);
 *     - its description does not warn that it charges, spends money or cannot be undone (MONEY_OR_IRREVERSIBLE).
 *   DELETE is always destructive. A manual entry decides its tool outright.
 *
 * The title is ToolDef.title when a tool sets one, else derived from the name (`bulk_delist_listings` → "Bulk
 * delist listings", with acronyms kept: SKU, CSV, AI, eBay...).
 *
 * ── OPEN WORLD (`openWorldHint`) ─────────────────────────────────────
 * openWorldHint is true when the tool can read from or write to a system Crossly does not control, or reach people
 * outside the seller's account:
 *   - a connected marketplace (eBay, Poshmark, Mercari, Depop...): publish, crosspost, relist, delist, an update to a
 *     live listing that syncs out, price and stock pushes, imports from a platform, label and shipment calls, account
 *     connect / refresh / disconnect. The seller owning the marketplace account does not make it closed-world;
 *   - any third-party integration: an email / IMAP server, a CRM, an AI provider key test, a print / mail service, a
 *     design tool, accounting, a POS, a carrier, a webhook URL, a scrape or a URL fetch;
 *   - messages and offers that reach a buyer;
 *   - public, open-ended data: the public Crossly market, catalogue and comps across all sellers, public profiles and
 *     directories, external catalogues and registries (StockX, a grader's cert lookup, the chain).
 * Decided by, in order (the first that matches makes the tool open-world):
 *   1. OPEN_WORLD_TOOLS, by name: the tools whose handler hides its routes (a helper or factory) yet reaches out.
 *   2. OPEN_WORLD_ROUTES, any method: route families that call a third party live even to read (a marketplace's
 *      shipment, its taxonomy, an OAuth authorize URL, a QuickBooks chart of accounts). ANY route of the tool matching.
 *   3. A write (not read-only) when:
 *        - any of its routes matches OPEN_WORLD_WRITE_ROUTES (listing publish / update / delist families, order
 *          fulfilment on the marketplace, connections and integrations, price and offer automation...); or
 *        - its name carries an OPEN_WORLD_VERBS word (publish, crosspost, relist, delist, sync, connect, scrape,
 *          reply, send, test...); or
 *        - its description says it pushes or syncs to the marketplaces (OPEN_WORLD_DESCRIPTION), not negated.
 *   4. A READ-ONLY tool whose EVERY route matches OPEN_WORLD_READ_ROUTES (public, cross-account data). A `/mine`,
 *      `/me` or `/my` segment is the caller's own slice and never matches.
 *   Else false: the tool acts only on the signed-in account's own data inside Crossly (its listings and inventory as
 *   stored, orders, inbox, analytics, settings) or on Crossly's own reference tables (taxonomy, brands, countries,
 *   its fee schedule).
 */
import { withAiDisclosure } from './ai-disclosure.js';
import { OPERATIONS } from './generated/operations.js';
import {
  OPEN_WORLD_READ_ROUTES,
  OPEN_WORLD_ROUTES,
  OPEN_WORLD_WRITE_ROUTES,
  PREVIEW_ROUTE,
} from './open-world-routes.js';
import { titleFromName } from './titles.js';
import type { ToolDef } from './tools/types.js';
import { toolViewMeta } from './view-meta.js';

export { OPEN_WORLD_READ_ROUTES, OPEN_WORLD_ROUTES, OPEN_WORLD_WRITE_ROUTES } from './open-world-routes.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** What a method (or a manual entry) decides: both hints always explicit booleans. */
export interface Hints {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint?: boolean;
}

export interface ToolAnnotations extends Hints {
  title: string;
  openWorldHint: boolean;
}

// `\)?` after the name: a transformed module calls an import as `(0, __vi_import_0__.apiGet)(...)` (vitest, bundlers).
const CALL_PATTERNS: Array<[HttpMethod, RegExp]> = [
  ['GET', /\b(?:apiGet|storeGet)\)?\s*(?:<[^>]*>)?\s*\(|['"]GET['"]/g],
  ['POST', /\bapiPost\)?\s*(?:<[^>]*>)?\s*\(|['"]POST['"]/g],
  ['PUT', /\bapiPut\)?\s*(?:<[^>]*>)?\s*\(|['"]PUT['"]/g],
  ['PATCH', /\bapiPatch\)?\s*(?:<[^>]*>)?\s*\(|['"]PATCH['"]/g],
  ['DELETE', /\bapiDelete\)?\s*(?:<[^>]*>)?\s*\(|['"]DELETE['"]/g],
];

/** The one HTTP method a handler's source calls, or null when it calls none it can see, or more than one kind. */
export function methodFromSource(source: string): HttpMethod | null {
  const found = new Set<HttpMethod>();
  for (const [method, re] of CALL_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(source)) found.add(method);
  }
  return found.size === 1 ? [...found][0]! : null;
}

export function toolMethod(tool: Pick<ToolDef, 'operation' | 'handler'>): HttpMethod | null {
  if (tool.operation) {
    const row = (OPERATIONS as Record<string, { method: string } | undefined>)[tool.operation];
    if (row) return row.method.toUpperCase() as HttpMethod;
  }
  return methodFromSource(tool.handler.toString());
}

const READ: Hints = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
/** A write that only adds a record or computes an answer (see the docblock, DESTRUCTIVE). */
const ADDITIVE: Hints = { readOnlyHint: false, destructiveHint: false };
const DESTRUCTIVE: Hints = { readOnlyHint: false, destructiveHint: true };

/**
 * The annotations a method implies, before the additive check. GET reads; every write starts destructive (PUT and
 * DELETE repeat harmlessly, so they are idempotent too).
 */
export function annotationsForMethod(method: HttpMethod | null): Hints | undefined {
  switch (method) {
    case 'GET':
      return { ...READ };
    case 'DELETE':
    case 'PUT':
      return { ...DESTRUCTIVE, idempotentHint: true };
    case 'POST':
    case 'PATCH':
      return { ...DESTRUCTIVE };
    default:
      return undefined;
  }
}

/**
 * Name words (snake_case parts) that keep a write destructive even when its verb looks additive: it deletes or ends
 * something, moves money, binds the seller to a buyer, or reaches past Crossly in a way that cannot be called back.
 */
const DESTRUCTIVE_WORDS = new Set([
  'accept',
  'airdrop',
  'archive',
  'bid',
  'burn',
  'buy',
  'buyout',
  'cancel',
  'cashout',
  'charge',
  'claim',
  'close',
  'combine',
  'crosspost',
  'decline',
  'declare',
  'delete',
  'delist',
  'detach',
  'disconnect',
  'discard',
  'dispute',
  'end',
  'execute',
  'exercise',
  'fund',
  'hard',
  'liquidate',
  'merge',
  'message',
  'mint',
  'overwrite',
  'pay',
  'payout',
  'payouts',
  'publish',
  'purchase',
  'purge',
  'reclone',
  'redeem',
  'refund',
  'reject',
  'relist',
  'remove',
  'replace',
  'reply',
  'reset',
  'resolve',
  'respond',
  'revert',
  'revoke',
  'rotate',
  'sell',
  'send',
  'settle',
  'stake',
  'stop',
  'submit',
  'swap',
  'tip',
  'transfer',
  'unlink',
  'unstake',
  'void',
  'wipe',
  'withdraw',
]);

/** Verbs of a write that only ADDS a new record and changes nothing that exists. */
const ADDITIVE_VERBS = new Set(['create', 'add', 'log', 'duplicate']);

/** Verbs of a POST that computes an answer and stores nothing the seller has (a preview, a quote, a key test). */
const NON_MUTATING_VERBS = new Set([
  'preview',
  'preflight',
  'quote',
  'estimate',
  'simulate',
  'render',
  'parse',
  'translate',
  'suggest',
  'lookup',
  'check',
  'test',
  'validate',
  'export',
  'get',
  'search',
  'compare',
  'plan',
]);

/** Description phrases tool authors already use to warn that a call costs money or cannot be taken back. */
export const MONEY_OR_IRREVERSIBLE: readonly RegExp[] = [
  /\bCHARGES\b/, // the shouted warning only: "records its own charges" is not one
  /\bspends? (?:real )?money\b|\bmoves money\b|\breal money\b|cannot be undone|can't be undone|\birreversibl/i,
  /\bpermanently (?:delete|remove|erase)/i,
];

/**
 * Tools the method derivation cannot classify, or classifies wrongly, decided by reading each one. Action-switch
 * tools that mix reads and writes are destructive unless every write they can make is additive.
 */
export const MANUAL_ANNOTATIONS: Readonly<Record<string, Hints>> = {
  // ── Reads only: every action is a GET (the handler calls a helper, so the derivation could not see it).
  gift_finder: READ,
  listing_insight: READ,
  discover_more: READ,
  delivery_info: READ,
  list_upcoming_shows: READ,
  live_show_buyer: READ,
  price_guarantee: READ,
  inventory_insights: READ,

  // ── Named like an addition or a check, but it changes existing records.
  bulk_create_listings: DESTRUCTIVE, // publishes every listing to its marketplaces
  log_sourcing_receipt: DESTRUCTIVE, // the ledger holds 200 entries: adding one drops the oldest (OpenAI review 2026-12-27)
  create_return: DESTRUCTIVE, // opens a return on a buyer's order, which changes the order's state
  scaffold_world_game: ADDITIVE, // its API call is a GET, but it writes the template's files into a new local folder
  create_experiment: DESTRUCTIVE, // a sequential experiment can change the live price at changeAt
  bulk_check_listing_status: DESTRUCTIVE, // rewrites each listing's status from the marketplace
  add_listings_to_platform_campaign: DESTRUCTIVE, // enrols live listings in a paid marketplace ad campaign
  add_vault_markets_collateral: DESTRUCTIVE, // answers a margin call: posts cash or CBX, or pays down a loan
  create_p2p_loan_offer: DESTRUCTIVE, // lends the seller's money when a borrower takes it
  create_grading_submission: DESTRUCTIVE, // sends cards to a grader, a paid service

  // ── A POST that writes nothing: a preview or a check the route takes as a body (a long id list).
  preview_bulk_update: READ,
  preview_bulk_delist: READ,
  preflight_bulk_crosspost: READ,
  list_by_ids: READ, // hydrates up to 200 listings by id

  // ── A GET with a side effect: it writes, so it is not read-only.
  // Reads the marketplace's live shipment and records a label it finds on the Crossly order (sets fields on it).
  order_platform_label_state: DESTRUCTIVE,
  order_whatnot_shipment: DESTRUCTIVE,
  // Reads a thread and marks it read (lowers the unread count): changes the conversation's state.
  conversation_messages: DESTRUCTIVE,

  // ── Writes that only add (a new record, an AI draft, a request); nothing existing changes.
  reviews_suggest_reply: ADDITIVE, // AI drafts only, nothing is posted
  video_requests: ADDITIVE, // ask a seller for a video
  attach_listings_to_show: ADDITIVE, // adds listings to a show's run-of-show

  // ── Mixed or helper-calling writes that change existing records: destructive.
  assign_record: { ...DESTRUCTIVE, idempotentHint: true }, // assign or unassign; `changed: false` on a repeat
  bulk_assign_records: DESTRUCTIVE,
  goals_set: DESTRUCTIVE, // create (POST) or change (PATCH) a goal
  save_automatic_discount: DESTRUCTIVE, // create (POST) or replace (PUT)
  save_promo_rule: DESTRUCTIVE,
  save_loyalty_tier: DESTRUCTIVE,
  reviews_set_flags: DESTRUCTIVE, // hide / feature on the showcase
  collection_sets: DESTRUCTIVE, // reads + a PUT of the buyer's own set goal
  shop_the_look: DESTRUCTIVE, // reads + replace the seller's own tags
  seller_loyalty_club: DESTRUCTIVE, // reads + save the club
  own_price_match: DESTRUCTIVE, // reads + a settings PUT
  price_rule_save: DESTRUCTIVE, // creates a rule or rewrites one (POST or PATCH by id)
  size_memory: DESTRUCTIVE, // reads + record (or change) a size answer
  followed_sellers: DESTRUCTIVE, // list + follow / unfollow
  product_passport: DESTRUCTIVE, // read + claim a passport for the buyer
  listing_audio_summary: DESTRUCTIVE, // read or (re)generate a summary
  conversation_offer_action: DESTRUCTIVE, // accept / decline a buyer's offer
  conversation_block_buyer: DESTRUCTIVE, // hides the thread and blocks the buyer from messaging or buying
  bulk_ai_respond: DESTRUCTIVE, // mode send messages buyers with no review step
  run_product_set_bulk_action: DESTRUCTIVE, // delist / relist every listing in the set
  order_correct_tracking: DESTRUCTIVE, // replaces tracking already sent to the marketplace
  order_whatnot_generate_label: DESTRUCTIVE, // a label purchase (surcharges are the seller's)
  reserve_grading_slot: DESTRUCTIVE, // the card is charged when the run locks
  take_over_listing: DESTRUCTIVE, // withdraws the app's open commands
  take_over_order: DESTRUCTIVE,
  copy_offer_rules: DESTRUCTIVE, // offer rules send real offers once on, like save_offer_rules
  own_marketplace_app: DESTRUCTIVE, // remove deletes the seller's app credentials
  linear_integration: DESTRUCTIVE, // disconnect
  asana_integration: DESTRUCTIVE, // update, test_task, disconnect
  sentry_integration: DESTRUCTIVE, // unlink, disconnect
  card_breaks_seller: DESTRUCTIVE, // draw is final
  manage_variation_group: DESTRUCTIVE, // publish to marketplaces, delete
  reprice_assign: DESTRUCTIVE, // changes live prices on a schedule, delete
  carrier_pickup: DESTRUCTIVE, // books a courier
  scan_forms: DESTRUCTIVE, // a SCAN form closes the labels on it
  save_offer_rules: DESTRUCTIVE, // an active rule sends real offers to real buyers
  run_offer_rules_now: DESTRUCTIVE, // confirm sends accept / counter / decline answers to buyers
  save_marketplace_ad_rule: DESTRUCTIVE, // enrols listings in paid ad campaigns
  reviews_reply: DESTRUCTIVE, // public reply; the buyer is notified
  live_show_seller: DESTRUCTIVE, // buy_label charges
  live_studio: DESTRUCTIVE, // start / end a show, delete clips
  live_destinations: DESTRUCTIVE, // delete
  stories: DESTRUCTIVE, // delete
  story_highlights: DESTRUCTIVE, // delete, remove_item
  passports: DESTRUCTIVE, // revoke
  seller_video_requests: DESTRUCTIVE, // answer / decline reach the buyer
  seller_rentals: DESTRUCTIVE, // release_deposit, cancel, claim
  // Buyer-side tools (deprecated here, moved to @crossly/buyer-mcp): most spend money or delete.
  subscriptions: DESTRUCTIVE, // subscribe charges the saved card
  hunts: DESTRUCTIVE, // mode offer / buy spends money
  group_buy: DESTRUCTIVE, // join places a hold
  shop_together: DESTRUCTIVE,
  instant_offers: DESTRUCTIVE, // accept sells
  purchase_extras: DESTRUCTIVE, // cancel_split, cancel_return
  fit_garments: DESTRUCTIVE, // delete
  card_breaks: DESTRUCTIVE, // hold buys a spot
  together_room: DESTRUCTIVE, // leave, remove_item
  market_orders: DESTRUCTIVE, // bid spends money
  vault: DESTRUCTIVE, // sell, withdraw
  packs: DESTRUCTIVE, // open charges the card
  try_on: DESTRUCTIVE, // delete
  protection_plans: DESTRUCTIVE, // cancel
  shop_with_friends: DESTRUCTIVE, // remove members
  outfit_boards: DESTRUCTIVE, // delete
  loyalty_clubs: DESTRUCTIVE, // leave
  gift_registries: DESTRUCTIVE, // delete
  layaways: DESTRUCTIVE, // pay, cancel
  rentals: DESTRUCTIVE, // book, buyout, pay_extension
  answer_my_offer: DESTRUCTIVE, // withdraw / accept a counter
  saved_for_later: DESTRUCTIVE, // remove
  combined_total_requests: DESTRUCTIVE,
  manage_wishlist: DESTRUCTIVE, // remove_item
};

const nameWords = (name: string) => name.split(/[_-]/).filter(Boolean);

/**
 * First words that are a verb of their own, so the name is verb-first and its last word is a noun
 * (`set_vault_markets_pro_quote` sets a quote; `answer_wholesale_quote` answers one): the last word is not read.
 */
const LEADING_VERBS = new Set([
  'accept',
  'answer',
  'apply',
  'approve',
  'archive',
  'assign',
  'attach',
  'book',
  'cancel',
  'change',
  'claim',
  'clear',
  'close',
  'complete',
  'confirm',
  'connect',
  'copy',
  'decide',
  'delete',
  'disable',
  'dismiss',
  'edit',
  'enable',
  'end',
  'fix',
  'fund',
  'generate',
  'grant',
  'hide',
  'import',
  'invite',
  'issue',
  'join',
  'leave',
  'link',
  'mark',
  'merge',
  'move',
  'pause',
  'pay',
  'publish',
  'push',
  'put',
  'record',
  'redeem',
  'refresh',
  'reject',
  'release',
  'remove',
  'rename',
  'reorder',
  'replace',
  'report',
  'request',
  'reserve',
  'reset',
  'resolve',
  'restore',
  'resume',
  'retry',
  'revert',
  'revoke',
  'rotate',
  'run',
  'save',
  'schedule',
  'send',
  'set',
  'share',
  'skip',
  'start',
  'stop',
  'submit',
  'sync',
  'take',
  'toggle',
  'transfer',
  'unlink',
  'unschedule',
  'update',
  'upload',
  'verify',
  'vote',
  'withdraw',
]);

/**
 * The verb of a tool name: its first word (after a leading `bulk`), plus the last word of a noun-first name
 * (`order_platform_label_quote`, `imap_create`).
 */
function nameVerbs(name: string): string[] {
  const words = nameWords(name);
  const first = words[0] === 'bulk' && words.length > 1 ? words[1]! : words[0]!;
  if (ADDITIVE_VERBS.has(first) || NON_MUTATING_VERBS.has(first) || LEADING_VERBS.has(first)) return [first];
  return [first, words[words.length - 1]!];
}

/** Whether a write only adds a record or computes an answer (see the docblock, DESTRUCTIVE). */
export function writeIsAdditive(tool: Pick<ToolDef, 'name' | 'description'>): boolean {
  const verbs = nameVerbs(tool.name);
  const additive = verbs.some((v) => ADDITIVE_VERBS.has(v) || NON_MUTATING_VERBS.has(v));
  if (!additive) return false;
  if (nameWords(tool.name).some((w) => DESTRUCTIVE_WORDS.has(w))) return false;
  return !MONEY_OR_IRREVERSIBLE.some((re) => re.test(tool.description));
}

/**
 * Tools that reach a third-party system or the open world whose handler hides its routes (a helper, a factory or
 * a path builder), decided by reading each one (see the docblock, OPEN WORLD rule 1).
 */
export const OPEN_WORLD_TOOLS: ReadonlySet<string> = new Set([
  'import_design', // fetches a Figma / Canva file URL
  'check_listing_duplicates', // compares against the listings on the connected marketplaces (OpenAI review 2026-12-27)
  'order_update', // a tracking number is sent on to the marketplace; status changes fire the seller's webhooks
  'card_breaks_seller', // sells spots to buyers and reveals the draw to them
  'start_group_buy', // opens a public group buy that buyers join and pay into
  'gift_finder', // searches the public catalogue (deprecated buyer tool)
  'discover_more', // parties, price guide across the public market (deprecated buyer tool)
  'orders_bulk_cancel', // cancels each order on its marketplace
  'set_connection_panel', // a marketplace account's settings, applied on the marketplace
  'run_connection_panel_action', // e.g. imports every eBay business policy
  'sharing_schedule_create', // shares the seller's closet on the marketplace on a schedule
  'sharing_schedule_update',
  'sharing_schedule_run_now',
  'apply_listing_proposal', // pushes the approved changes to the marketplaces
  'regenerate_listing_proposal', // re-drafts with the AI provider
  'reprice_assign', // changes live marketplace prices on a schedule
  'manage_variation_group', // publishes the group to marketplaces
  'carrier_pickup', // books a carrier
  'scan_forms', // carrier SCAN forms
  'save_offer_rules', // sends offers to buyers on the marketplaces
  'save_marketplace_ad_rule', // enrols listings in the marketplace's ad campaigns
  'linear_integration', // Linear
  'asana_integration', // Asana
  'sentry_integration', // Sentry
  'live_destinations', // restreams to YouTube, Facebook, TikTok, any RTMP server
  'live_show_seller', // buy_label goes to the carrier
  'reviews_reply', // a public reply the buyer is notified of
  'seller_video_requests', // answers reach the buyer
  'bulk_ai_respond', // messages buyers on their marketplaces
  // The listing automations: offers, shares, relists, price drops, bumps, follows and likes on the marketplaces.
  'send_offers_to_likers',
  'share_listings',
  'relist_stale_listings',
  'drop_listing_prices',
  'bump_listings',
  'share_listings_to_party',
  'follow_back_followers',
  'like_back_likers',
  'combine_duplicate_listings', // OpenAI's review (2026-12-27) reads these three as reaching a marketplace or a provider
  'magic_scan',
  'order_link_listing',
  // Confirming or undoing a detected event runs its actions: record a sale and delist elsewhere, relist, restock...
  'confirm_detected_event',
  'undo_detected_event',
  'confirm_event_decision',
  'confirm_email_event',
  'reprocess_email_event',
  'push_email_event',
]);

/** Name words of a write that reaches a marketplace, a third party or a buyer (OPEN WORLD rule 3). */
const OPEN_WORLD_VERBS = new Set([
  'publish',
  'republish',
  'crosspost',
  'relist',
  'delist',
  'reclone',
  'sync',
  'scrape',
  'connect',
  'disconnect',
  'reconnect',
  'reply',
  'send',
  'message',
  'respond',
  'test',
  'retest',
  'pull',
  'refund',
  'void',
  'repost',
]);

/**
 * A description that says the write pushes, syncs, delists or ends something on the marketplaces (OPEN WORLD rule 3),
 * e.g. "the new quantities are pushed to the marketplaces", "delists the item on the other marketplaces". Read per sentence; a sentence with a
 * negation ("does NOT propagate edits to live marketplace listings") does not count.
 */
const OPEN_WORLD_DESCRIPTION =
  /\b(?:push(?:es|ed)?|sync(?:s|ed)?|propagat\w*|updated on|delist\w*|relist\w*|ends?|ending|takes? them off)\b[^.]{0,80}\bmarketplaces?\b/i;
const NEGATION = /\b(?:not|never|no)\b/i;

function descriptionPushesOut(description: string): boolean {
  return description.split(/(?<=[.:;])\s+/).some((s) => OPEN_WORLD_DESCRIPTION.test(s) && !NEGATION.test(s));
}

// A `/mine`, `/me` or `/my` segment is the caller's own slice of a public family: never open-world.
const OWN_SEGMENT = /\/(mine|me|my)(\/|$)/;

// A `/v1/...` path in a handler's source; a `${...}` in a template literal is a path parameter.
const ROUTE_LITERAL = /[`'"](\/v1\/[^`'"?\s]*)/g;

/** The route templates a tool calls: its operation's path, else the `/v1/...` literals in its handler. */
export function toolRoutes(tool: Pick<ToolDef, 'operation' | 'handler'>): string[] {
  if (tool.operation) {
    const row = (OPERATIONS as Record<string, { path: string } | undefined>)[tool.operation];
    if (row) return [row.path];
  }
  const routes = new Set<string>();
  for (const m of tool.handler.toString().matchAll(ROUTE_LITERAL)) {
    routes.add(m[1]!.replace(/\$\{[^}]*\}/g, '{p}').replace(/\/$/, '/{p}'));
  }
  return [...routes];
}

/** Whether a tool reaches a third-party system or the open world (see the docblock, OPEN WORLD). */
export function toolOpenWorld(
  tool: Pick<ToolDef, 'name' | 'description' | 'operation' | 'handler'>,
  readOnly: boolean,
): boolean {
  if (OPEN_WORLD_TOOLS.has(tool.name)) return true;
  const routes = toolRoutes(tool);
  if (routes.some((r) => OPEN_WORLD_ROUTES.some((re) => re.test(r)))) return true;
  if (!readOnly) {
    if (routes.some((r) => !PREVIEW_ROUTE.test(r) && OPEN_WORLD_WRITE_ROUTES.some((re) => re.test(r)))) return true;
    if (nameWords(tool.name).some((w) => OPEN_WORLD_VERBS.has(w))) return true;
    return descriptionPushesOut(tool.description);
  }
  return (
    routes.length > 0 && routes.every((r) => !OWN_SEGMENT.test(r) && OPEN_WORLD_READ_ROUTES.some((re) => re.test(r)))
  );
}

/** The hints for a tool (no title): see the module docblock for the order. */
export function toolHints(
  tool: Pick<ToolDef, 'name' | 'description' | 'operation' | 'handler'>,
): Hints & { openWorldHint: boolean } {
  const hints = methodHints(tool);
  return { ...hints, openWorldHint: toolOpenWorld(tool, hints.readOnlyHint) };
}

function methodHints(tool: Pick<ToolDef, 'name' | 'description' | 'operation' | 'handler'>): Hints {
  const manual = MANUAL_ANNOTATIONS[tool.name];
  if (manual) return { ...manual };
  const method = toolMethod(tool);
  const byMethod = annotationsForMethod(method);
  if (!byMethod) return { ...DESTRUCTIVE }; // nothing could tell: assume it may destroy
  if (byMethod.readOnlyHint || method === 'DELETE') return byMethod;
  return writeIsAdditive(tool) ? { ...byMethod, destructiveHint: false } : byMethod;
}

export { titleFromName } from './titles.js';

export function toolTitle(tool: Pick<ToolDef, 'name' | 'title'>): string {
  return tool.title ?? titleFromName(tool.name);
}

export function toolAnnotations(
  tool: Pick<ToolDef, 'name' | 'title' | 'description' | 'operation' | 'handler'>,
): ToolAnnotations {
  return { title: toolTitle(tool), ...toolHints(tool) };
}

/** A tool as `tools/list` serves it: the title at the top level (MCP 2025-06-18) and in the annotations. */
export function listedTool(tool: ToolDef) {
  const annotations = toolAnnotations(tool);
  return {
    name: tool.name,
    title: annotations.title,
    description: withAiDisclosure(tool.name, tool.description),
    inputSchema: tool.inputSchema,
    annotations,
    ...(tool.view ? { _meta: toolViewMeta(tool.view) } : {}),
  };
}
