import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Price DEPTH (docs/PRICE-DATA-DEPTH.md): typed price series, metrics, offers, sellers and canonical product facts for one
 * price product. Shared public data (seller names are the public business names a marketplace shows). MONEY is integer
 * CENTS in every result, never dollars.
 */

const PRODUCT_ID = {
  type: 'string',
  format: 'uuid',
  description: 'Crossly price product id (from price_products_search or price_deals_list).',
} as const;
const SELLER_SOURCE = {
  type: 'string',
  description: 'Marketplace id the seller is on, e.g. amazon (the offer source).',
} as const;
const SELLER_KEY = { type: 'string', description: 'The seller key from an offer (sellerKey).' } as const;

const sellerPath = (args: Record<string, unknown>) =>
  `/v1/price-history/sellers/${encodeURIComponent(String(args.source))}/${encodeURIComponent(String(args.sellerKey))}`;

export const priceDepthTools: ToolDef[] = [
  {
    name: 'price_depth_get',
    description:
      'Keepa-style depth for one product: one price series per type (amazon first party, new_3p, new_fba, new_fbm, buybox, ' +
      'used grades, open_box, warehouse, lightning...) per store, metric series (sales rank per category, rating x10, review ' +
      'and offer counts, coupon, deal flag), and stats: lowest / highest / time-weighted average per type, estimated monthly ' +
      'sales from sales-rank improvements (a heuristic, with the badge lower bound when shown), out-of-stock percent, offer-count ' +
      'and rating trend. All prices are integer cents. 404 when Crossly has no history. Read-only.',
    inputSchema: {
      type: 'object',
      required: ['productId'],
      properties: {
        productId: PRODUCT_ID,
        days: {
          type: 'integer',
          enum: [7, 30, 90, 180, 365, 730, 1095],
          description: 'Window in days (1095 = all history). Default 90.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-history/depth', { productId: args.productId, ...(args.days ? { days: args.days } : {}) }),
  },
  {
    name: 'price_offers_get',
    description:
      'The sellers offering one product right now, grouped by condition (new, open_box, refurb, used, graded) and fulfilment ' +
      '(fba, fbm, store, marketplace, pickup), cheapest total first, the buy box offer flagged, with each public seller ' +
      "summary (name, positive-feedback percent). `history` adds each offer's 90-day price history. Prices are integer cents. Read-only.",
    inputSchema: {
      type: 'object',
      required: ['productId'],
      properties: {
        productId: PRODUCT_ID,
        history: { type: 'boolean', description: "Include each offer's price history (last 90 days). Default false." },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-history/offers', { productId: args.productId, ...(args.history ? { history: true } : {}) }),
  },
  {
    name: 'price_facts_get',
    description:
      'Canonical product facts merged across stores: brand, manufacturer, model, gtins, mpn, sku, category path, images, ' +
      'bullets, description, rating and breakdown, colour / size / material, weight (grams), dimensions (mm), dates and ' +
      'store extras. Each field carries its source and the stores that disagreed. Read-only. No money fields (any price is cents elsewhere).',
    inputSchema: {
      type: 'object',
      required: ['productId'],
      properties: { productId: PRODUCT_ID },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/price-history/facts', { productId: args.productId }),
  },
  {
    name: 'price_seller_get',
    description:
      'A public marketplace seller seen on offers: business name, positive-feedback percent and count, first and last seen, ' +
      'and how many products it offers (active and ever). 404 for an unknown seller. Read-only (no money fields; prices elsewhere are cents).',
    inputSchema: {
      type: 'object',
      required: ['source', 'sellerKey'],
      properties: { source: SELLER_SOURCE, sellerKey: SELLER_KEY },
      additionalProperties: false,
    },
    handler: (args) => apiGet(sellerPath(args)),
  },
  {
    name: 'price_seller_products',
    description:
      "Where a seller offers products: each product with the seller's current price in integer cents, condition, " +
      'fulfilment, buy box flag, and when the seller was first and last seen offering it. Most recently seen first; page on ' +
      'with `meta.nextCursor`. Read-only.',
    inputSchema: {
      type: 'object',
      required: ['source', 'sellerKey'],
      properties: {
        source: SELLER_SOURCE,
        sellerKey: SELLER_KEY,
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page. Default 25.' },
        cursor: { type: 'string', description: 'The meta.nextCursor of the previous page.' },
        activeOnly: { type: 'boolean', description: 'Only offers still seen (hide delisted ones). Default false.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`${sellerPath(args)}/products`, {
        ...(args.limit ? { limit: args.limit } : {}),
        ...(args.cursor ? { cursor: args.cursor } : {}),
        ...(args.activeOnly ? { activeOnly: true } : {}),
      }),
  },
];
