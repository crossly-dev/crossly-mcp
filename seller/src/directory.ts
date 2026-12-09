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

let cached: ToolDef[] | null = null;

/** The tools of the `directory` toolset, in domain order. */
export function directoryTools(): ToolDef[] {
  cached ??= DIRECTORY_DOMAINS.flat().filter((t) => directoryExclusion(t) === null);
  return cached;
}
