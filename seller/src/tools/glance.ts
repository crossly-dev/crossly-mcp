import { apiGet } from '../api.js';
import type { ToolDef } from './types.js';

/**
 * The glance (GET /v1/glance): the numbers and short to-ship list a watch face or a home-screen widget shows.
 * Its own file and its own array: the hosted default toolset is built from named arrays (directory.ts), so this
 * tool is served by `analytics`, `core` and `all`, never by the default.
 */
export const glanceTools: ToolDef[] = [
  {
    name: 'get_glance',
    description:
      'The store at a glance, in one small answer: revenue (net sales of the last 30 calendar days, as ' +
      '{ days, netSalesCents } in CENTS of the store currency named by the top-level currency, every sale converted ' +
      'at the exchange rate of its own day; the same number as get_analytics_summary; unconvertedSales counts sales ' +
      'left out because their currency has no rate), toShip (orders waiting to be ' +
      'shipped: needs_fulfillment + label_purchased + late_shipment of orders_counts), unread (unread conversations ' +
      'plus unread offers, the unread.total of inbox_counts) and orders (the newest orders waiting to be shipped, ' +
      'newest first). Each order is flat: id, title, sku, priceCents (CENTS of the currency of that order, null ' +
      'while the sale details are pending), currency (the ISO code of that order, which can differ per order), quantity, platform, status, buyer (name or marketplace username), shipTo (city and region only, ' +
      'never a street address), reference (the order number to show), createdAt and shipByAt. A part the token ' +
      'may not read is null: revenue needs analytics:read, toShip and orders need orders:read, unread needs ' +
      'inbox:read. Use it for a quick status check; for the full order rows use list_orders.',
    inputSchema: {
      type: 'object',
      properties: {
        orders: {
          type: 'integer',
          minimum: 0,
          maximum: 20,
          default: 12,
          description: 'How many orders waiting to be shipped to list, newest first (0-20). 0 = the numbers only.',
        },
        tz: {
          type: 'string',
          description: 'IANA time zone for the revenue day boundaries, e.g. America/New_York. Default UTC.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/glance', { orders: args.orders, tz: args.tz }),
  },
];
