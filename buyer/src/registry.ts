/**
 * The buyer tool registry — every Buyer API endpoint, in one array.
 *
 * ── WHY IT IS ITS OWN MODULE ─────────────────────────────────────────
 * `index.ts` is the MCP server's ENTRY POINT: it calls `main()` at the bottom,
 * so importing anything from it starts a server on stdio. `@crossly/buyer-cli`
 * generates its whole command tree from this list, and a CLI that spawned an
 * MCP server merely by asking "what commands exist?" would be a genuinely
 * confusing bug.
 *
 * One definition, two surfaces, no second list to keep in step.
 *
 * This server is the single home for buyer-principal endpoints: the seller
 * server (`@crossly/mcp`) only keeps the buyer tools that can spend money.
 */
import { appointmentTools } from './tools/appointments.js';
import { buyerTools } from './tools/buyer.js';
import { passportTools } from './tools/passports.js';
import { vaultTools } from './tools/vault.js';
import { homeTools } from './tools/home.js';
import { phoneWidgetTools } from './tools/phone-widget.js';
import { wholesaleTools } from './tools/wholesale.js';
import { walletTools } from './tools/wallets.js';
import { loyaltyTools } from './tools/loyalty.js';
import { groupBuyTools } from './tools/group-buys.js';
import { storeTools } from './tools/stores.js';
import { companyTools } from './tools/companies.js';
import { catalogTools } from './tools/catalog.js';
import { commerceTools } from './tools/commerce.js';
import { creationReviewTools } from './tools/creation-reviews.js';
import { dropTools } from './tools/drops.js';
import { eventTools } from './tools/events.js';
import { friendsBoardsClubsTools } from './tools/friends-boards-clubs.js';
import { giftCardTools } from './tools/gift-cards.js';
import { listTools } from './tools/lists.js';
import { liveShopTools } from './tools/live-shop.js';
import { liveShowTools } from './tools/live-shows.js';
import { orderTools } from './tools/orders.js';
import { tradeDropTools } from './tools/trade-drops.js';
import { w7Tools } from './tools/w7.js';
import { wave3Tools } from './tools/wave3.js';
import { xmarketExtraTools } from './tools/xmarket-fit-breaks-room.js';
import { xmarketTools } from './tools/xmarket.js';
import type { ToolDef } from './tools/types.js';

export type { ToolDef } from './tools/types.js';

export const ALL_TOOLS: ToolDef[] = [
  ...buyerTools,
  ...vaultTools,
  ...homeTools,
  ...wholesaleTools,
  ...passportTools,
  ...walletTools,
  ...loyaltyTools,
  ...groupBuyTools,
  ...storeTools,
  ...companyTools,
  // Moved from the seller server's buyer tools (they stay there, deprecated, for one release). The ones that
  // can spend money did not move: this server never spends (see registry.test.ts).
  ...catalogTools,
  ...commerceTools,
  ...creationReviewTools,
  ...dropTools,
  ...eventTools,
  ...friendsBoardsClubsTools,
  ...giftCardTools,
  ...listTools,
  ...liveShopTools,
  ...liveShowTools,
  ...orderTools,
  ...appointmentTools,
  ...tradeDropTools,
  ...w7Tools,
  ...wave3Tools,
  ...xmarketExtraTools,
  ...phoneWidgetTools,
  ...xmarketTools,
];

/** Lookup by name, for dispatchers on both frontends. */
export const TOOL_INDEX: Map<string, ToolDef> = new Map(ALL_TOOLS.map((t) => [t.name, t]));
