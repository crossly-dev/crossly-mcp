/**
 * The `directory` toolset: what the hosted endpoint serves when the client names none (a bare
 * https://crossly.net/shop/mcp). The seller server's twin is packages/mcp/src/directory.ts; this one is stricter,
 * because the account behind it is a shopper's:
 *
 *   - READS of the shopper's own cart, orders, wishlists, offers, cashback and credit, and of the public catalog;
 *   - exactly the writes named in DIRECTORY_WRITES: adding to the cart or a wishlist, creating a wishlist, and pricing
 *     the cart. Each only adds something the person can take back in the app, and none commits them to anything;
 *   - no tool that moves money or commits the buyer (an offer, a bid, a redemption, a cancellation, a return), none
 *     that changes or deletes something that exists, and none that runs several operations behind one `action` or
 *     `view` argument (OpenAI's and Anthropic's directory reviews both refuse those).
 *
 * Every tool stays reachable: `?toolsets=core`, `?toolsets=all` or a named toolset serves exactly what the stdio
 * server does. `__tests__/directory.test.ts` pins the list by name, so the default never widens by accident.
 */
import { toolAnnotations, toolMethod, toolRoutes } from './annotations.js';
import { appointmentTools } from './tools/appointments.js';
import { buyerTools } from './tools/buyer.js';
import { catalogTools } from './tools/catalog.js';
import { commerceTools } from './tools/commerce.js';
import { dropTools } from './tools/drops.js';
import { eventTools } from './tools/events.js';
import { giftCardTools } from './tools/gift-cards.js';
import { listTools } from './tools/lists.js';
import { liveShopTools } from './tools/live-shop.js';
import { loyaltyTools } from './tools/loyalty.js';
import { orderTools } from './tools/orders.js';
import { storeTools } from './tools/stores.js';
import type { ToolDef } from './tools/types.js';
import { walletTools } from './tools/wallets.js';

/**
 * The domains the default draws from, in the order it lists them. Left out on purpose: Vault Markets (investing),
 * the Crossly World home, wholesale, trade drops and companies (buying for a business), and the app-screen helpers
 * (live shows, creation reviews, boards and rooms, passports, group buys, try-on and the other action tools).
 */
const DIRECTORY_DOMAINS: readonly (readonly ToolDef[])[] = [
  buyerTools,
  catalogTools,
  storeTools,
  listTools,
  liveShopTools,
  commerceTools,
  orderTools,
  giftCardTools,
  walletTools,
  loyaltyTools,
  eventTools,
  dropTools,
  appointmentTools,
];

/**
 * The only writes in the default. Each adds one thing to the shopper's own cart or wishlists (or prices the cart and
 * stores nothing); the person can remove it in the app, and nothing is bought, offered or reserved.
 */
export const DIRECTORY_WRITES: ReadonlySet<string> = new Set([
  'add_to_my_cart',
  'quote_my_cart',
  'create_my_wishlist',
  'add_to_my_wishlist',
]);

/** Name words of a tool that pays or commits the buyer: never in the default, read or not. */
const COMMIT_WORDS = new Set([
  'accept',
  'bid',
  'buy',
  'checkout',
  'pay',
  'purchase',
  'redeem',
  'reorder',
  'tip',
  'topup',
  'withdraw',
]);

/** Reads of the kept domains the default still leaves out. All of them stay in their named toolsets. */
const LEFT_OUT_NAMES = new Set([
  // payment instruments: brand and last four digits are more than a shopping assistant needs by default
  'list_my_saved_cards',
  // what the person compared on other stores, and the profile derived from it
  'list_my_shopping_activity',
  'get_my_shopping_preferences',
  // conversations with the Crossly shopping agent (their scope is buyer:agent:write, reads included)
  'list_shopping_agent_sessions',
  'get_shopping_agent_session',
  // camera scanning in the app
  'list_scan_sessions',
  'get_scan_session',
]);

/** Why a tool is not in the default, or null when it is. */
export function directoryExclusion(
  tool: ToolDef,
): 'several_operations' | 'commits_the_buyer' | 'changes_data' | 'left_out' | null {
  // One tool, one operation: no `action` argument, one HTTP method the handler's source shows, one route.
  if (
    Object.hasOwn(tool.inputSchema.properties, 'action') ||
    toolMethod(tool) === null ||
    toolRoutes(tool).length !== 1
  ) {
    return 'several_operations';
  }
  const words = tool.name.split(/[_-]/);
  if (words.some((w) => COMMIT_WORDS.has(w))) return 'commits_the_buyer';
  if (!toolAnnotations(tool).readOnlyHint && !DIRECTORY_WRITES.has(tool.name)) return 'changes_data';
  if (LEFT_OUT_NAMES.has(tool.name)) return 'left_out';
  return null;
}

let cached: ToolDef[] | null = null;

/** The tools of the `directory` toolset, in domain order. */
export function directoryTools(): ToolDef[] {
  cached ??= DIRECTORY_DOMAINS.flat().filter((t) => directoryExclusion(t) === null);
  return cached;
}
