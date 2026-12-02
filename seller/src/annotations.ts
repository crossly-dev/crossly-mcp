/**
 * MCP tool annotations: a human `title` plus `readOnlyHint` / `destructiveHint` / `idempotentHint`, so a client
 * (Claude, Cursor, Hermes...) can run reads without a confirmation prompt and ask before anything destructive.
 * Anthropic's Connectors Directory requires every tool to carry a `title` and either `readOnlyHint: true` or an
 * explicit `destructiveHint`; `__tests__/annotations.test.ts` holds every tool to that.
 *
 * ── HOW A TOOL IS CLASSIFIED ─────────────────────────────────────────
 *   1. MANUAL_ANNOTATIONS below, by tool name: the tools whose HTTP method cannot be told from their definition
 *      (an action-switch tool that both reads and writes, or a handler that calls a helper). Each entry is decided
 *      by reading the tool; a new such tool fails the test until it is listed here.
 *   2. Else the HTTP method, from the tool's `operation` (its row in the shared OPERATIONS table: the route's real
 *      method), else from the calls its handler makes (`apiGet` / `storeGet` / `apiPost` / `storeSend('DELETE', ...)`
 *      ...), read from the handler's source text: one kind of call only.
 *        GET    → read-only.
 *        DELETE → destructive.
 *        POST / PATCH / PUT → a write; destructive when the tool's name carries a destructive verb (delist, cancel,
 *                 refund, accept, purchase, payout, send...) or its description says it charges or spends money or
 *                 cannot be undone (DESTRUCTIVE_WORDS, MONEY_OR_IRREVERSIBLE); otherwise additive (destructiveHint
 *                 false). Over-marking is the safe direction: it only costs a confirmation prompt.
 *   3. Else (nothing could tell): read-write and destructive, the conservative default.
 *
 * The title is ToolDef.title when a tool sets one, else derived from the name (`list_bulk_delist` → "List bulk
 * delist", with acronyms kept: SKU, CSV, AI, eBay...).
 *
 * ── OPEN WORLD (`openWorldHint`) ─────────────────────────────────────
 * OpenAI's ChatGPT app directory wants `readOnlyHint`, `destructiveHint` AND `openWorldHint` as explicit booleans on
 * every tool, so every tool here carries all three (the test fails a tool missing any).
 *   false (the default): the tool acts on the signed-in account's own, bounded data: its listings, inventory,
 *          orders, inbox, analytics, settings, holdings, and its connected marketplace accounts (publishing to the
 *          seller's own eBay or Poshmark is still closed-world: the target is the seller's account).
 *   true:  the target is public or open-ended: a search or browse of the public Crossly market, catalogue or shop
 *          across all sellers; public comps, prices, indexes and order books; public profiles, rooms and directories;
 *          external catalogues and registries (StockX, a grader's cert lookup, the chain); fetching or scraping an
 *          arbitrary URL. Decided by:
 *     1. OPEN_WORLD_TOOLS, by name: writes and helper-calling tools that reach public data (URL import, scrape).
 *     2. Else, a READ-ONLY tool whose every route matches OPEN_WORLD_READ_ROUTES (route families that serve public,
 *        cross-account data). A write to a public surface (listing an NFT, an RSVP) is the caller's own act on their
 *        own account, so the route rule never makes a write open-world.
 *   Crossly's own reference tables (taxonomy, brands, countries, its fee schedule) are bounded, not open-world.
 */
import { OPERATIONS } from './generated/operations.js';
import type { ToolDef } from './tools/types.js';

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
const WRITE: Hints = { readOnlyHint: false, destructiveHint: false };
const DESTRUCTIVE: Hints = { readOnlyHint: false, destructiveHint: true };

/** The annotations a method implies, before the name check. GET reads; DELETE destroys (and repeats harmlessly). */
export function annotationsForMethod(method: HttpMethod | null): Hints | undefined {
  switch (method) {
    case 'GET':
      return { ...READ };
    case 'DELETE':
      return { ...DESTRUCTIVE, idempotentHint: true };
    case 'PUT':
      return { ...WRITE, idempotentHint: true };
    case 'POST':
    case 'PATCH':
      return { ...WRITE };
    default:
      return undefined;
  }
}

/**
 * Name words (snake_case parts) that make a write destructive: it deletes or ends something, moves money, binds the
 * seller to a buyer, or reaches past Crossly in a way that cannot be called back (a message, a published listing).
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

/** Description phrases tool authors already use to warn that a call costs money or cannot be taken back. */
const MONEY_OR_IRREVERSIBLE: readonly RegExp[] = [
  /\bCHARGES\b/, // the shouted warning only: "records its own charges" is not one
  /\bspends? (?:real )?money\b|\bmoves money\b|\breal money\b|cannot be undone|can't be undone|\birreversibl/i,
  /\bpermanently (?:delete|remove|erase)/i,
];

/**
 * Tools the method derivation cannot classify (or classifies too mildly), decided by reading each one.
 * Action-switch tools that mix reads and writes are marked destructive (the conservative choice: a client asks
 * before every call, reads included) unless every write they can make is additive; splitting them into read and
 * write tools is the long-term fix.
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

  // ── Additive or reversible writes (create / update / assign; nothing deleted, charged or sent).
  assign_record: { ...WRITE, idempotentHint: true }, // assign or unassign; `changed: false` on a repeat
  bulk_assign_records: WRITE,
  goals_set: WRITE, // create (POST) or change (PATCH) a goal
  save_automatic_discount: WRITE, // create (POST) or replace (PUT)
  save_promo_rule: WRITE,
  save_loyalty_tier: WRITE,
  attach_listings_to_show: WRITE,
  reviews_set_flags: WRITE, // hide / feature on the showcase; never changes the public review
  reviews_suggest_reply: WRITE, // AI drafts only, nothing is posted
  collection_sets: WRITE, // reads + a PUT of the buyer's own set goal
  shop_the_look: WRITE, // reads + replace the seller's own tags
  seller_loyalty_club: WRITE, // reads + save the club
  own_price_match: WRITE, // reads + a settings PUT
  size_memory: WRITE, // reads + record a size answer
  followed_sellers: WRITE, // list + follow / unfollow
  video_requests: WRITE, // ask a seller for a video
  product_passport: WRITE, // read + claim a passport for the buyer

  // ── One method, so the derivation would call them additive, but an action they take is destructive.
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

  // ── Mixed read/write tools with at least one destructive action: destructive, conservatively.
  own_marketplace_app: DESTRUCTIVE, // remove deletes the seller's app credentials
  linear_integration: DESTRUCTIVE, // disconnect
  sentry_integration: DESTRUCTIVE, // unlink, disconnect
  card_breaks_seller: DESTRUCTIVE, // draw is final
  manage_variation_group: DESTRUCTIVE, // publish to marketplaces, delete
  reprice_assign: DESTRUCTIVE, // changes live prices on a schedule, delete
  carrier_pickup: DESTRUCTIVE, // books a courier
  scan_forms: DESTRUCTIVE, // a SCAN form closes the labels on it
  save_offer_rules: DESTRUCTIVE, // an active rule sends real offers to real buyers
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
  listing_audio_summary: WRITE, // read or generate a summary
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

function nameIsDestructive(name: string): boolean {
  return name.split(/[_-]/).some((w) => DESTRUCTIVE_WORDS.has(w));
}

/** Tools that reach public or open-ended targets whatever their method (see the docblock, OPEN WORLD rule 1). */
export const OPEN_WORLD_TOOLS: ReadonlySet<string> = new Set([
  'import_listing_by_url', // fetches the pasted live marketplace URL
  'import_design', // fetches a Figma / Canva file URL
  'comp_watchlist_scrape', // scrapes sold comps from other marketplaces
  'gift_finder', // searches the public catalogue (deprecated buyer tool)
  'discover_more', // parties, price guide across the public market (deprecated buyer tool)
]);

/**
 * Route families that serve public, cross-account data (OPEN WORLD rule 2), matched against a read-only tool's
 * route templates (`{id}` for a path parameter). A read tool is open-world only when EVERY route it calls matches.
 */
export const OPEN_WORLD_READ_ROUTES: readonly RegExp[] = [
  // Public Crossly market, catalogue and comps across all sellers; external catalogues and registries.
  /^\/v1\/pricing\/sold-comps/,
  /^\/v1\/market\//,
  /^\/v1\/catalog\/lookup/,
  /^\/v1\/stockx\/catalog/,
  /^\/v1\/comp-watchlists\/\{[^}]*\}\/recent$/, // external sold comps scraped from other marketplaces
  /^\/v1\/grading\/verify-cert/,
  /^\/v1\/sourcing\/demand$/, // what buyers looked for on other sites
  /^\/v1\/trade-block\/posts/,
  /^\/v1\/production\/runs$/,
  /^\/v1\/shop\/listings\//,
  /^\/v1\/apps(\/\{[^}]*\})?$/, // the public app directory
  /^\/v1\/public\//,
  // The buyer-facing catalogue (deprecated buyer tools still served here).
  /^\/v1\/buyer\/(catalog|listings|anywhere|identify|events)(\/|$)/,
  /^\/v1\/buyer\/scan$/,
  /^\/v1\/buyer\/(sellers|stores)\//,
  // Public profiles.
  /^\/v1\/sellers\/[^/]+\/(profile|share-targets)$/,
  /^\/v1\/reputation\/(?!mine)[^/]+$/,
  // Crossly World and Carnival public places, directories and boards.
  /^\/v1\/(streets|neighbourhoods|main-stage|festivals)(\/|$)/,
  /^\/v1\/homes\/(of-the-week|(?!mine)[^/]+)$/,
  /^\/v1\/world\/(pulse|items\/search|shelf|skus|best-dressed|promoted|hunt\/scoreboard|wishes|fireflies|lanterns|kites|arcade|jobs\/board|decor\/market)(\/|$)/,
  /^\/v1\/world\/market(\/(?!listings)|$)/,
  /^\/v1\/world\/places\/[^/]+\/(offers|seller|bundles|trades|items\/)/,
  /^\/v1\/world\/games(\/\{[^}]*\}\/leaderboard)?$/,
  /^\/v1\/world\/(trials\/[^/]+\/leaderboard|crew\/leaderboards|spaces(\/whats-on)?|hall)$/,
  /^\/v1\/games\/leaderboards$/,
  /^\/v1\/worlds\/(discover|charts|search|plaza|launcher|experience-events\/upcoming|players\/)/,
  /^\/v1\/worlds\/games\/[^/]+\/servers$/,
  /^\/v1\/spatial\/(public|address|auction\/public)(\/|$)/,
  /^\/v1\/spatial\/streets(\/\{[^}]*\}(\/leases)?)?$/,
  /^\/v1\/toolbox\/assets$/,
  /^\/v1\/tcg\/[^/]+\/ladder$/,
  // NFT directory, books and the chain.
  /^\/v1\/web3\/(browse|collections|rankings|featured|resolve|activity|profiles|search)(\/|$)/,
  /^\/v1\/web3\/(drops|listings|sales)$/,
  /^\/v1\/nft-market\/listings$/,
  // Vault Markets public market data: marks, books, tape, indexes, estimates, public series and markets.
  /^\/v1\/vault-markets\/(movers|market|rates|compare|grading-signal|report|press|correlations|estimates-accuracy|opening|pop-reports|rfq\/open|mm\/key|oracle)(\/|$)/,
  /^\/v1\/vault-markets\/(supply|worth|value|auctions(\/lots\/.+)?|dcm(\/(contracts|options-inputs)\/.+)?)$/,
  /^\/v1\/vault-markets\/pro\/(snapshot|depth|tape|stats|candles)$/,
  /^\/v1\/vault-markets\/(indexes|index-(methodology|calendar|events|judgments|committee|consultations|feed)|proof-of-reserves|profiles|widgets|marks|key-stats|estimates|liquidity|risk-stats|gem-rate|market-model|calls)(\/|$)/,
  /^\/v1\/vault-markets\/bullion\/(keys|for)(\/|$)/,
  /^\/v1\/vault-markets\/p2p\/(offers|auctions)$/,
  /^\/v1\/vault-markets\/shares\/series(\/\{[^}]*\}(\/(book|tape|history|appraisals|updates))?)?$/,
  /^\/v1\/vault-markets\/shares\/(drops|baskets)(\/|$)/,
  /^\/v1\/vault-markets\/options\/(series|chain|iv|contracts|analytics|combos\/book)(\/|$)/,
  /^\/v1\/vault-markets\/predictions\/(markets|board|will-it-hit|daily-prices|rulebook|leaderboard|forecasters|comments)(\/|$)/,
  /^\/v1\/vault-markets\/(paper\/leaderboard|follows\/(leaderboards|profiles\/)|hall\/lenders)/,
  /^\/v1\/vault-markets\/world\/(floor|market-open|creator-rooms|cohosts|lounge)(\/|$)/,
];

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

/** Whether a tool's target is public or open-ended (see the docblock, OPEN WORLD). */
export function toolOpenWorld(tool: Pick<ToolDef, 'name' | 'operation' | 'handler'>, readOnly: boolean): boolean {
  if (OPEN_WORLD_TOOLS.has(tool.name)) return true;
  if (!readOnly) return false;
  const routes = toolRoutes(tool);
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
  const byMethod = annotationsForMethod(toolMethod(tool));
  if (!byMethod) return { ...DESTRUCTIVE }; // nothing could tell: assume it may destroy
  if (byMethod.readOnlyHint) return byMethod;
  if (
    !byMethod.destructiveHint &&
    (nameIsDestructive(tool.name) || MONEY_OR_IRREVERSIBLE.some((re) => re.test(tool.description)))
  ) {
    return { ...byMethod, destructiveHint: true };
  }
  return byMethod;
}

/** Words a title keeps in a fixed spelling. */
const TITLE_WORDS: Readonly<Record<string, string>> = {
  ai: 'AI',
  api: 'API',
  cbx: 'CBX',
  crm: 'CRM',
  csv: 'CSV',
  dao: 'DAO',
  ebay: 'eBay',
  id: 'ID',
  ids: 'IDs',
  imap: 'IMAP',
  nft: 'NFT',
  nfts: 'NFTs',
  oauth: 'OAuth',
  p2p: 'P2P',
  pat: 'PAT',
  pdf: 'PDF',
  po: 'PO',
  pos: 'POS',
  qr: 'QR',
  rtmp: 'RTMP',
  sku: 'SKU',
  skus: 'SKUs',
  sms: 'SMS',
  tcg: 'TCG',
  ui: 'UI',
  url: 'URL',
  urls: 'URLs',
  ups: 'UPS',
  usps: 'USPS',
  vm: 'VM',
  '1099k': '1099-K',
  mm: 'MM',
  tod: 'TOD',
  ipfs: 'IPFS',
  ar: 'AR',
  vr: 'VR',
  mcp: 'MCP',
  ssh: 'SSH',
  dns: 'DNS',
  faq: 'FAQ',
  kyc: 'KYC',
  otp: 'OTP',
  usdc: 'USDC',
  eth: 'ETH',
  sol: 'SOL',
};

/** `list_bulk_delist` → "List bulk delist" (sentence case, acronyms kept). */
export function titleFromName(name: string): string {
  const words = name.split(/[_-]+/).filter(Boolean);
  return words
    .map((w, i) => {
      const fixed = TITLE_WORDS[w.toLowerCase()];
      if (fixed) return fixed;
      return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    })
    .join(' ');
}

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
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations,
  };
}
