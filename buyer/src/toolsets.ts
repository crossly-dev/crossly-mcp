/**
 * Toolsets: serve a slice of the registry instead of every tool. The seller server's twin is
 * packages/mcp/src/toolsets.ts, and the hosted endpoint takes the same `?toolsets=` parameter:
 *
 *   hosted  `https://crossly.net/shop/mcp?toolsets=shopping,vault`   default: directory
 *   stdio   every tool, as before (index.ts)
 *
 * `directory` is the hosted default: reads of the shopper's own cart, orders, wishlists, offers and the catalog, and
 * four writes that fill a cart or a wishlist (directory.ts). `core` is day-to-day shopping in full (DEFAULT_CORE);
 * `all` is everything. The other names are the keys of TOOLSET_GROUPS, where every tool domain of the registry is
 * filed exactly once (__tests__/directory.test.ts fails a domain that is missing or filed twice).
 */
import { directoryTools } from './directory.js';
import { appointmentTools } from './tools/appointments.js';
import { buyerTools } from './tools/buyer.js';
import { catalogTools } from './tools/catalog.js';
import { commerceTools } from './tools/commerce.js';
import { companyTools } from './tools/companies.js';
import { creationReviewTools } from './tools/creation-reviews.js';
import { dropTools } from './tools/drops.js';
import { eventTools } from './tools/events.js';
import { friendsBoardsClubsTools } from './tools/friends-boards-clubs.js';
import { giftCardTools } from './tools/gift-cards.js';
import { groupBuyTools } from './tools/group-buys.js';
import { homeTools } from './tools/home.js';
import { phoneWidgetTools } from './tools/phone-widget.js';
import { listTools } from './tools/lists.js';
import { liveShopTools } from './tools/live-shop.js';
import { liveShowTools } from './tools/live-shows.js';
import { loyaltyTools } from './tools/loyalty.js';
import { orderTools } from './tools/orders.js';
import { passportTools } from './tools/passports.js';
import { storeTools } from './tools/stores.js';
import { tradeDropTools } from './tools/trade-drops.js';
import type { ToolDef } from './tools/types.js';
import { vaultTools } from './tools/vault.js';
import { w7Tools } from './tools/w7.js';
import { walletTools } from './tools/wallets.js';
import { wave3Tools } from './tools/wave3.js';
import { wholesaleTools } from './tools/wholesale.js';
import { xmarketExtraTools } from './tools/xmarket-fit-breaks-room.js';
import { xmarketTools } from './tools/xmarket.js';

/** Every tool domain of the registry, under one toolset. */
export const TOOLSET_GROUPS = {
  /** A person's own shopping on Crossly: profile, cart, wishlists, offers, orders, the catalog and its sellers. */
  shopping: [
    buyerTools,
    catalogTools,
    commerceTools,
    listTools,
    storeTools,
    orderTools,
    giftCardTools,
    walletTools,
    loyaltyTools,
    groupBuyTools,
    eventTools,
    dropTools,
    appointmentTools,
    liveShopTools,
    liveShowTools,
    creationReviewTools,
    friendsBoardsClubsTools,
    passportTools,
    w7Tools,
    wave3Tools,
    xmarketTools,
    xmarketExtraTools,
    phoneWidgetTools,
  ],
  /** Vault Markets, read only: holdings, indexes, shares, options and prediction markets. */
  vault: [vaultTools],
  /** The person's home in Crossly World. */
  home: [homeTools],
  /** Buying for a business: wholesale quotes and order sheets, trade drops, companies and spend approvals. */
  business: [wholesaleTools, tradeDropTools, companyTools],
} satisfies Record<string, readonly ToolDef[][]>;

export type ToolsetName = keyof typeof TOOLSET_GROUPS;

export const TOOLSET_NAMES = Object.keys(TOOLSET_GROUPS) as ToolsetName[];

/** A toolset a selection can report: a TOOLSET_GROUPS key, or the curated `directory` set. */
export type SelectedToolset = ToolsetName | 'directory';

/** What `core` expands to. */
const DEFAULT_CORE: readonly ToolsetName[] = ['shopping'];

export class UnknownToolsetError extends Error {
  readonly unknown: string[];
  constructor(unknown: string[]) {
    super(
      `Unknown toolset${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}. ` +
        `Valid: core, all, ${TOOLSET_NAMES.join(', ')}, directory.`,
    );
    this.name = 'UnknownToolsetError';
    this.unknown = unknown;
  }
}

/**
 * The tools a toolset spec serves. `spec` is a comma-separated list (whitespace and case ignored); empty or absent
 * means `directory`. Throws UnknownToolsetError on a name that is not a toolset, rather than silently serving less.
 */
export function selectTools(spec: string | undefined | null): {
  toolsets: SelectedToolset[];
  tools: ToolDef[];
} {
  const names = (spec ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const wanted = names.length ? names : ['directory'];
  const special = new Set(['all', 'core', 'directory']);
  const unknown = wanted.filter((n) => !special.has(n) && !Object.hasOwn(TOOLSET_GROUPS, n));
  if (unknown.length) throw new UnknownToolsetError(unknown);

  const picked = new Set<ToolsetName>();
  let directory = false;
  for (const n of wanted) {
    if (n === 'directory') directory = true;
    else if (n === 'all') TOOLSET_NAMES.forEach((t) => picked.add(t));
    else if (n === 'core') DEFAULT_CORE.forEach((t) => picked.add(t));
    else picked.add(n as ToolsetName);
  }
  const named = TOOLSET_NAMES.filter((t) => picked.has(t));
  const groups: ToolDef[][][] = named.map((t) => TOOLSET_GROUPS[t]);
  if (!directory) return { toolsets: named, tools: groups.flat(2) };
  // `directory` plus named toolsets: the directory's tools first, then each other tool once.
  const tools = [...directoryTools()];
  const seen = new Set(tools.map((t) => t.name));
  for (const t of groups.flat(2)) {
    if (seen.has(t.name)) continue;
    seen.add(t.name);
    tools.push(t);
  }
  return { toolsets: ['directory', ...named], tools };
}
