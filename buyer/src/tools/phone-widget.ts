import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The glance the Crossly Shop app's phone widgets show, as one read: where the person's parcels are, which watched
 * or wishlisted items got cheaper, a few of today's deals and the next drop. Read only and cached for five minutes; nothing here
 * buys, cancels or changes anything. Kept out of the hosted default list (directory.ts): the default already has the
 * order and wishlist reads, and this is the compact form for a status surface.
 */
export const phoneWidgetTools: ToolDef[] = [
  {
    name: 'get_my_phone_widget_summary',
    description:
      'The compact summary the Crossly Shop phone widgets show. orders: up to three parcels worth watching, most ' +
      'pressing first, each with stage (processing, shipped, in_transit, out_for_delivery, delivered, problem), ' +
      'carrier, statusDetail and estimatedDelivery (a day, or null), plus activeCount for how many there are in all. ' +
      'priceDrops: up to three saved items that cost less than when the person started watching them or saved them to ' +
      'a wishlist, each with source (watchlist or wishlist), wishlistName, wasCents and nowCents (in CENTS), plus ' +
      'count; filled only when the token also holds buyer:wishlist:read. deals: up to ' +
      'three items marked down today (priceCents, wasCents) and nextDrop (name, dropAt) or null. Every entry carries ' +
      'webUrl. Use it to answer "where is my parcel" or "did anything I watch get cheaper" in one call. Requires ' +
      'buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/widget/summary'),
  },
  // The watch-sized glance (docs/BUYER-GLANCE.md). Kept out of the hosted default list like the summary above.
  {
    name: 'get_my_glance',
    description:
      'The small glance a watch shows, in one read. headline: the single most pressing thing (kind, a ready English ' +
      'text, title, count, ref). orders: count and the orders worth a look, most pressing first, each with ' +
      'reference, title, stage (processing, shipped, in_transit, out_for_delivery, delivered, problem), carrier, eta ' +
      '(a day), lastEvent, shippedAt and deliveredAt. offers: awaitingYou, toPay and the offers themselves, soonest ' +
      'to expire first (kind, title, itemCount, amountCents, listedCents, currency, expiresAt). priceDrops: count ' +
      'and the saved items that cost less than when they were saved, biggest saving first (slug, title, source, ' +
      'listName, wasCents, nowCents, dropCents, currency). unreadMessages: seller messages not yet read. Amounts ' +
      'are in CENTS. Each section needs its own scope (buyer:orders:read, buyer:offers:read, buyer:wishlist:read, ' +
      'buyer:profile:read) and is null without it; the call needs at least one of the four. Read only.',
    inputSchema: {
      type: 'object',
      properties: {
        orders: { type: 'integer', minimum: 0, maximum: 10, description: 'How many orders to list (default 5). 0 = the count only.' },
        limit: {
          type: 'integer',
          minimum: 0,
          maximum: 5,
          description: 'How many offers and how many price drops to list, each (default 3). 0 = the counts only.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/buyer/glance', { orders: args.orders, limit: args.limit }),
  },
];
