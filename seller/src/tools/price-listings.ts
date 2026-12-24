import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Price LISTINGS (docs/PRICE-DATA-DEPTH.md "Listings"): brands, category best-seller / new-release / movers snapshots with
 * position changes, seller storefronts and a product's category rank history, read off store list pages. Shared public
 * data. MONEY is integer CENTS in every result, never dollars.
 */

const SOURCE = {
  type: 'string',
  description: 'Marketplace id the data is from, e.g. amazon or walmart (the `source` field of earlier results).',
} as const;
const DAYS = {
  type: 'integer',
  enum: [30, 90, 180, 365],
  description: 'Window in days. Default 90 (list-page rows are kept 90 days).',
} as const;

const seg = (v: unknown) => encodeURIComponent(String(v));

export const priceListingsTools: ToolDef[] = [
  {
    name: 'price_brands_list',
    description:
      'Search and rank the brands Crossly has seen on store category, search and storefront pages: product count, average ' +
      'price (integer cents) and average rating x10 (0 to 50). Sort by product count, average price (only brands with 3+ ' +
      'products) or name. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 80, description: 'Brand name contains this text (case-insensitive).' },
        source: SOURCE,
        sort: {
          type: 'string',
          enum: ['products', 'avg_price', 'name'],
          description: 'Order of the result. Default products (most products first).',
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Brands returned. Default 25.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-history/brands', {
        ...(args.q ? { q: args.q } : {}),
        ...(args.source ? { source: args.source } : {}),
        ...(args.sort ? { sort: args.sort } : {}),
        ...(args.limit ? { limit: args.limit } : {}),
      }),
  },
  {
    name: 'price_brand_get',
    description:
      'One brand: its products with the current price, the price distribution (min, max, average, median, quartiles, buckets; ' +
      'integer cents), the stores that carry it, average rating, and the product-count and average-price trend over time. ' +
      '404 for an unknown brand key. Read-only.',
    inputSchema: {
      type: 'object',
      required: ['brandKey'],
      properties: {
        brandKey: {
          type: 'string',
          maxLength: 96,
          description: 'Brand key from price_brands_list (the brandKey field).',
        },
        source: SOURCE,
        days: DAYS,
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Products returned. Default 30.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/price-history/brands/${seg(args.brandKey)}`, {
        ...(args.source ? { source: args.source } : {}),
        ...(args.days ? { days: args.days } : {}),
        ...(args.limit ? { limit: args.limit } : {}),
      }),
  },
  {
    name: 'price_categories_list',
    description:
      'The category tree per store (nested by parent) with the ranked lists seen for each node (bestsellers, new_releases, ' +
      'movers, most_wished). Use a node categoryKey with price_category_get. Read-only.',
    inputSchema: {
      type: 'object',
      properties: { source: SOURCE },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/price-history/categories', args.source ? { source: args.source } : {}),
  },
  {
    name: 'price_category_get',
    description:
      'The latest best-sellers / new-releases / movers snapshot of one category with position CHANGES against the previous ' +
      'snapshot: per row the previous position, change (positive = climbed), move (new, up, down, same) and how many ' +
      'snapshots in a row it held a place; plus dropped rows, a summary (new entries, climbed, fell, biggest moves) and price ' +
      'stats (integer cents). 404 for an unknown category. Read-only.',
    inputSchema: {
      type: 'object',
      required: ['source', 'categoryKey'],
      properties: {
        source: SOURCE,
        categoryKey: {
          type: 'string',
          maxLength: 200,
          description: 'Category key from price_categories_list (categoryKey).',
        },
        kind: {
          type: 'string',
          enum: ['bestsellers', 'new_releases', 'movers', 'most_wished'],
          description: 'Which ranked list. Default bestsellers.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        `/v1/price-history/categories/${seg(args.source)}/${seg(args.categoryKey)}`,
        args.kind ? { kind: args.kind } : {},
      ),
  },
  {
    name: 'price_storefront_get',
    description:
      "A marketplace seller's storefront: the latest catalog snapshot (products with price and rating, price distribution in " +
      'integer cents), the seller-reported product total, and product-count and positive-feedback history with first-to-last ' +
      'change. 404 when Crossly has no storefront data for the seller. Read-only.',
    inputSchema: {
      type: 'object',
      required: ['source', 'sellerKey'],
      properties: {
        source: SOURCE,
        sellerKey: { type: 'string', maxLength: 96, description: 'The seller key from an offer (sellerKey).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Products returned. Default 50.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        `/v1/price-history/sellers/${seg(args.source)}/${seg(args.sellerKey)}/storefront`,
        args.limit ? { limit: args.limit } : {},
      ),
  },
  {
    name: 'price_category_ranks_get',
    description:
      "A product's position history (1 = top) in every best-sellers / new-releases / movers list it appeared in: one series " +
      'per store, category and list, with current, best, worst and time-weighted average position. Read-only.',
    inputSchema: {
      type: 'object',
      required: ['productId'],
      properties: {
        productId: {
          type: 'string',
          format: 'uuid',
          description: 'Crossly price product id (from price_products_search or price_deals_list).',
        },
        days: DAYS,
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-history/category-ranks', {
        productId: args.productId,
        ...(args.days ? { days: args.days } : {}),
      }),
  },
];
