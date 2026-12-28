/**
 * MCP tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), so a client (Claude
 * Desktop, ChatGPT, Cursor, Hermes...) can run reads without a confirmation prompt and warn before a delete or a
 * spend. Every tool carries `readOnlyHint`, `destructiveHint` and `openWorldHint` as explicit booleans: OpenAI's
 * ChatGPT app directory requires all three, and `__tests__/annotations.test.ts` fails a tool missing any.
 *
 * ── READ / DESTRUCTIVE ───────────────────────────────────────────────
 *   1. MANUAL_ANNOTATIONS below, by tool name: the action-switch tools whose handler calls a helper, and writes the
 *      derivation would call additive but that spend or settle something. Each entry is decided by reading the tool.
 *   2. Else the HTTP method of the calls its handler makes (`apiGet` / `apiPost` / `apiDelete` ...), read from the
 *      handler's source text: one kind of call only. GET → read-only; anything else → a write.
 *   3. Else (nothing could tell): read-write and destructive, the conservative default.
 *   EVERY write is destructive unless it only ADDS a new record (or computes an answer) and changes nothing that
 *   exists (the rule the seller server, @crossly/mcp, follows: OpenAI's app directory reads an overwrite, a bulk
 *   change or a settings change as "a material loss or a hard-to-reverse change"). A write is additive when its name's
 *   verb (first word, or last word of a noun-first name) is in ADDITIVE_VERBS (create, add, log...) or
 *   NON_MUTATING_VERBS (quote, preview, validate...), no name word is in DESTRUCTIVE_WORDS (accept, redeem, withdraw,
 *   leave...), and the description does not say it charges, spends money or cannot be undone. DELETE is always
 *   destructive. Over-marking only costs a confirmation prompt.
 *
 * ── OPEN WORLD ───────────────────────────────────────────────────────
 *   false (the default): the tool acts on the signed-in buyer's own, bounded data inside Crossly: their cart,
 *          orders, wishlists, offers to Crossly sellers, cases, homes, holdings, company and saved searches. Unlike
 *          the seller server, no buyer tool writes to a connected marketplace or a third-party integration.
 *   true:  the target is public or open-ended: browsing and searching the public Crossly marketplace and its
 *          sellers, public events and pages, public market data (indexes, series, prediction markets), and lookups
 *          across the open web (cheapest anywhere, identify a barcode or photo). Decided by OPEN_WORLD_TOOLS (by
 *          name), else a READ-ONLY tool whose every route matches OPEN_WORLD_READ_ROUTES. A write (an offer, an
 *          RSVP, a report) is the buyer's own act on their own account, so the route rule never makes one open-world.
 */
import type { ToolDef } from './tools/types.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** What a method (or a manual entry) decides: both hints always explicit booleans. */
export interface Hints {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint?: boolean;
}

export interface ToolAnnotations extends Hints {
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

export function toolMethod(tool: Pick<ToolDef, 'handler'>): HttpMethod | null {
  return methodFromSource(tool.handler.toString());
}

const READ: Hints = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
/** A write that only adds a record or computes an answer. */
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

/** Name words (snake_case parts) that keep a write destructive even when its verb looks additive. */
const DESTRUCTIVE_WORDS = new Set([
  'accept',
  'bid',
  'buy',
  'buyout',
  'cancel',
  'charge',
  'checkout',
  'clear',
  'delete',
  'leave',
  'pay',
  'purchase',
  'redeem',
  'remove',
  'revoke',
  'send',
  'withdraw',
]);

/** Verbs of a write that only ADDS a new record and changes nothing that exists. */
const ADDITIVE_VERBS = new Set(['create', 'add', 'log', 'duplicate']);

/** Verbs of a POST that computes an answer and stores nothing the buyer has. */
const NON_MUTATING_VERBS = new Set([
  'preview',
  'quote',
  'estimate',
  'simulate',
  'render',
  'parse',
  'suggest',
  'lookup',
  'check',
  'validate',
  'export',
  'list',
  'get',
  'search',
  'compare',
]);

/** Description phrases tool authors already use to warn that a call costs money or cannot be taken back. */
const MONEY_OR_IRREVERSIBLE: readonly RegExp[] = [
  /\bCHARGES\b/,
  /\bspends? (?:real )?money\b|\bmoves money\b|\breal money\b|cannot be undone|can't be undone|\birreversibl/i,
  /\bpermanently (?:delete|remove|erase)/i,
];

/** Tools the method derivation cannot classify (or classifies too mildly), decided by reading each one. */
export const MANUAL_ANNOTATIONS: Readonly<Record<string, Hints>> = {
  // ── Reads only: every action is a GET behind a helper.
  gift_finder: READ,
  listing_insight: READ,
  discover_more: READ,
  delivery_info: READ,
  live_show_buyer: READ,
  price_guarantee: READ,

  // ── Writes that only add a record; nothing existing changes.
  video_requests: ADDITIVE, // ask a seller for a video

  // ── Mixed or helper-calling writes that change existing records: destructive.
  followed_sellers: DESTRUCTIVE, // list + follow / unfollow
  size_memory: DESTRUCTIVE, // reads + record (or change) a size answer
  collection_sets: DESTRUCTIVE, // reads + a PUT of the buyer's own set goal
  listing_audio_summary: DESTRUCTIVE, // read or (re)generate a summary

  // ── One method, so the derivation would call them additive, but an action they take settles or spends.
  act_on_order: DESTRUCTIVE, // cancel refunds, mark received releases payment
  act_on_case: DESTRUCTIVE, // accept / reject a seller's refund offer, escalate
  decide_spend_approval: DESTRUCTIVE, // approves company spend

  // ── Mixed read/write tools with at least one destructive action: destructive, conservatively.
  answer_my_offer: DESTRUCTIVE, // withdraw / accept a counter
  shop_with_friends: DESTRUCTIVE, // remove members
  outfit_boards: DESTRUCTIVE, // delete
  loyalty_clubs: DESTRUCTIVE, // leave
  saved_for_later: DESTRUCTIVE, // remove
  combined_total_requests: DESTRUCTIVE,
  manage_wishlist: DESTRUCTIVE, // remove_item
  try_on: DESTRUCTIVE, // delete
  protection_plans: DESTRUCTIVE, // cancel
  gift_registries: DESTRUCTIVE, // delete
  fit_garments: DESTRUCTIVE, // delete
  card_breaks: DESTRUCTIVE, // hold buys a spot
  together_room: DESTRUCTIVE, // leave, remove_item
  shop_together: DESTRUCTIVE,
  instant_offers: DESTRUCTIVE, // accept sells
};

const nameWords = (name: string) => name.split(/[_-]/).filter(Boolean);

/** Whether a write only adds a record or computes an answer (see the docblock, READ / DESTRUCTIVE). */
export function writeIsAdditive(tool: Pick<ToolDef, 'name' | 'description'>): boolean {
  const words = nameWords(tool.name);
  const verbs = [words[0]!, words[words.length - 1]!];
  if (!verbs.some((v) => ADDITIVE_VERBS.has(v) || NON_MUTATING_VERBS.has(v))) return false;
  if (words.some((w) => DESTRUCTIVE_WORDS.has(w))) return false;
  return !MONEY_OR_IRREVERSIBLE.some((re) => re.test(tool.description));
}

function methodHints(tool: Pick<ToolDef, 'name' | 'description' | 'handler'>): Hints {
  const manual = MANUAL_ANNOTATIONS[tool.name];
  if (manual) return { ...manual };
  const method = toolMethod(tool);
  const byMethod = annotationsForMethod(method);
  if (!byMethod) return { ...DESTRUCTIVE }; // nothing could tell: assume it may destroy
  if (byMethod.readOnlyHint || method === 'DELETE') return byMethod;
  return writeIsAdditive(tool) ? { ...byMethod, destructiveHint: false } : byMethod;
}

/** Tools that reach public or open-ended targets whatever their method (see the docblock, OPEN WORLD). */
export const OPEN_WORLD_TOOLS: ReadonlySet<string> = new Set([
  'gift_finder', // searches the public catalogue
  'discover_more', // parties, price guide across the public market
  'identify_item', // a barcode or photo against the catalogue and the open web
  'scan_item',
  'start_lockon', // live identification of an object the buyer holds
  'observe_lockon',
  'confirm_lockon',
  'cart_optimizer', // prices a shopping list across the whole market
]);

/** Route families that serve public, cross-account data, matched against a read-only tool's route templates. */
export const OPEN_WORLD_READ_ROUTES: readonly RegExp[] = [
  /^\/v1\/buyer\/(catalog|listings|anywhere|events|hotspots)(\/|$)/,
  /^\/v1\/buyer\/(sellers|stores|passports)\//,
  /^\/v1\/buyer\/creations\/(?!reviewable)/,
  /^\/v1\/buyer\/vault-markets\/indexes(\/|$)/,
  /^\/v1\/buyer\/vault-markets\/shares\/series(\/\{[^}]*\}(\/history)?)?$/,
  /^\/v1\/buyer\/vault-markets\/shares\/(drops|baskets)(\/|$)/,
  /^\/v1\/buyer\/vault-markets\/options\/(series|chain|iv|analytics)(\/|$)/,
  /^\/v1\/buyer\/vault-markets\/predictions\/(markets|board|leaderboard|comments)(\/|$)/,
];

// A `/mine`, `/me` or `/my` segment is the caller's own slice of a public family: never open-world.
const OWN_SEGMENT = /\/(mine|me|my)(\/|$)/;

// A `/v1/...` path in a handler's source; a `${...}` in a template literal is a path parameter.
const ROUTE_LITERAL = /[`'"](\/v1\/[^`'"?\s]*)/g;

/** The route templates a tool's handler calls (`{p}` for a path parameter). */
export function toolRoutes(tool: Pick<ToolDef, 'handler'>): string[] {
  const routes = new Set<string>();
  for (const m of tool.handler.toString().matchAll(ROUTE_LITERAL)) {
    routes.add(m[1]!.replace(/\$\{[^}]*\}/g, '{p}').replace(/\/$/, '/{p}'));
  }
  return [...routes];
}

/** Whether a tool's target is public or open-ended (see the docblock, OPEN WORLD). */
export function toolOpenWorld(tool: Pick<ToolDef, 'name' | 'handler'>, readOnly: boolean): boolean {
  if (OPEN_WORLD_TOOLS.has(tool.name)) return true;
  if (!readOnly) return false;
  const routes = toolRoutes(tool);
  return (
    routes.length > 0 && routes.every((r) => !OWN_SEGMENT.test(r) && OPEN_WORLD_READ_ROUTES.some((re) => re.test(r)))
  );
}

export function toolAnnotations(tool: Pick<ToolDef, 'name' | 'description' | 'handler'>): ToolAnnotations {
  const hints = methodHints(tool);
  return { ...hints, openWorldHint: toolOpenWorld(tool, hints.readOnlyHint) };
}

/** Words a title keeps in a fixed spelling. */
const TITLE_WORDS: Readonly<Record<string, string>> = { ai: 'AI', fx: 'FX', id: 'ID', po: 'PO', usdc: 'USDC' };

/** `get_my_cart` → "Get my cart" (sentence case, acronyms kept), the way the seller server titles its tools. */
export function titleFromName(name: string): string {
  return name
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w, i) => TITLE_WORDS[w.toLowerCase()] ?? (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** A tool as `tools/list` serves it: the title at the top level (MCP 2025-06-18) and in the annotations. */
export function listedTool(tool: ToolDef) {
  const annotations = { title: titleFromName(tool.name), ...toolAnnotations(tool) };
  return {
    name: tool.name,
    title: annotations.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations,
  };
}
