---
name: crossly-reseller
description: Run a reseller's Crossly account with the Crossly tools. Use when the user asks about their sales, revenue or profit, what needs doing today, offers, buyer messages, orders to ship, stock or listings, or wants an item published to more marketplaces.
---

# Crossly for resellers

Crossly is a crosslisting platform for resellers. A seller lists an item once and publishes it to many marketplaces.
Crossly keeps the inventory in sync, and when an item sells on one marketplace it is taken down on the others.

The tools act on the signed-in seller's own Crossly account. Use them when the question is about that account.
A question that is not about the seller's account needs no Crossly tool: answer it directly.

## Which tool to start with

| The seller asks about | Start with | Notes |
| --- | --- | --- |
| Sales, revenue or profit for a period | `get_analytics_summary` | `days` is the number of calendar days, today included. `days: 1` is today. |
| What needs doing today | `get_analytics_today` | Takes no input. Returns counts: orders to ship, unread messages, listings worth relisting, drafts waiting. |
| Offers on Crossly's own marketplace | `list_crossly_offers` | Answer an offer with `respond_to_crossly_offer`, and only when the seller asks you to. |
| Buyer messages | `list_conversations` | Pass `filter: "needs_reply"` for the ones waiting on the seller. Reply with `reply_to_conversation`, and only when the seller asks you to. |
| Orders to ship | `list_orders` | Pass `status: "needs_fulfillment"`. |
| Stock | `list_inventory` | The seller's items, one row per item whatever it is listed on. |
| Listings | `list_listings` | What is live, sold or in draft, per marketplace. |
| Publishing to more marketplaces | `crosspost_listing` | Pass the item's `inventoryItemId` (from `list_inventory`) and the marketplace slugs in `platforms`. |

Read first, then act. When a request needs an id (an order, an offer, a conversation, an item), get it from the
matching list tool; never guess one.

## Confirm before anything that changes the account

Before calling a tool that does any of the following, say exactly what will happen and wait for a clear yes:

- publishes a listing or publishes an item to more marketplaces
- delists a listing
- changes a price
- replies to a buyer
- accepts, declines or counters an offer
- marks an order shipped

State the specifics in the confirmation: which item, which marketplaces, the new price, the exact text of the reply,
the offer and the amount. A yes to one action is not a yes to the next one: ask again for each.

If the seller says no, or the answer is unclear, do not call the tool.

## Retries

Tools that change something accept an `idempotencyKey`. Choose one key for an action and pass the same key again if
you retry that action, so it cannot happen twice. Use a new key for a new action.

## Reading results

- Money is reported in the unit the tool's description states (some fields are dollars, fields ending in `Cents`
  are cents). Say which currency amounts you are quoting and do not mix the two.
- A list tool returns one page. If the seller asks for a total, use the tool that reports totals rather than
  counting a page.
- When a tool reports an error, tell the seller what it said. Do not retry a refusal unchanged.
