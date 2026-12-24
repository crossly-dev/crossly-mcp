import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Price deals feed, product finder and compare (docs/PRICE-HISTORY.md "Deals, finder, compare"). The catalog is shared
 * public retail data (no seller names); `watched` / `watchId` are the signed-in seller's own. MONEY is integer CENTS.
 */

const pick = (args: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.filter((k) => args[k] !== undefined && args[k] !== '').map((k) => [k, args[k]]));

export const priceDealsTools: ToolDef[] = [
  {
    name: 'price_deals_list',
    description:
      'Deals feed: products whose retail price just dropped against the average of the prior window (24h, 7d or 30d), ' +
      'biggest first. Filter by drop %, price range (cents), brand, category text, store and in-stock; page with ' +
      '`meta.nextCursor`. Each row has the drop, the store, an https link, lowest-ever / 90-day-low flags and whether the ' +
      'seller already watches it (track with price_watch_add and the row productId). Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        minDropPct: {
          type: 'number',
          minimum: 0,
          maximum: 100,
          description: 'Smallest drop to show, as a percent of the prior-window average. Default 10.',
        },
        minPriceCents: {
          type: 'integer',
          minimum: 0,
          description: 'Lowest current price to show, in integer cents (1999 = $19.99).',
        },
        maxPriceCents: {
          type: 'integer',
          minimum: 0,
          description: 'Highest current price to show, in integer cents (1999 = $19.99).',
        },
        category: { type: 'string', description: 'Text in the title or model.' },
        brand: { type: 'string', description: 'Brand name, matched case-insensitively.' },
        store: { type: 'string', description: 'Platform id or host, e.g. walmart.' },
        inStockOnly: { type: 'boolean', description: 'Only rows whose latest read says in stock.' },
        sort: {
          type: 'string',
          enum: ['dropPct', 'dropCents', 'lowestEver', 'newest'],
          description:
            'dropPct = biggest percent drop first (default); dropCents = biggest dollar drop; lowestEver = products at their all-time low first; newest = most recent read first.',
        },
        window: {
          type: 'string',
          enum: ['24h', '7d', '30d'],
          description: 'How far back the drop is measured against the prior window: 24h, 7d (default) or 30d.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Rows per page, 1 to 50.' },
        cursor: { type: 'string', description: 'meta.nextCursor of the previous page.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        '/v1/price-deals',
        pick(args, [
          'minDropPct',
          'minPriceCents',
          'maxPriceCents',
          'category',
          'brand',
          'store',
          'inStockOnly',
          'sort',
          'window',
          'limit',
          'cursor',
        ]),
      ),
  },
  {
    name: 'price_products_search',
    description:
      'Product finder: search the shared price catalog by title, brand, model or barcode (pass q and/or brand). Same row ' +
      'shape as price_deals_list (current price, 30-day average, drop, lowest flags, watched). Prices are integer cents. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Words or a barcode.' },
        brand: { type: 'string', description: 'Brand name, matched case-insensitively.' },
        minPrice: {
          type: 'integer',
          minimum: 0,
          description: 'Lowest current price, in integer cents (1999 = $19.99).',
        },
        maxPrice: {
          type: 'integer',
          minimum: 0,
          description: 'Highest current price, in integer cents (1999 = $19.99).',
        },
        store: { type: 'string', description: 'Platform id or host, e.g. walmart.' },
        sort: {
          type: 'string',
          enum: ['relevance', 'priceAsc', 'priceDesc', 'dropPct', 'newest'],
          description:
            'relevance = best text match (default); priceAsc / priceDesc = by current price; dropPct = biggest percent drop first; newest = most recent read first.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Rows per page, 1 to 50.' },
        cursor: { type: 'string', description: 'meta.nextCursor of the previous page.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        '/v1/price-products',
        pick(args, ['q', 'brand', 'minPrice', 'maxPrice', 'store', 'sort', 'limit', 'cursor']),
      ),
  },
  {
    name: 'price_compare',
    description:
      "Compare 1 to 4 products: the best retail price per day on one shared day axis (null before a product's first read, " +
      'then carried forward) plus current, lowest and average per product. Integer cents. 404 for an unknown product. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
          minItems: 1,
          maxItems: 4,
          description: 'Product ids.',
        },
        days: { type: 'integer', minimum: 7, maximum: 1095, description: 'Default 90.' },
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-compare', {
        ids: (args.ids as string[]).join(','),
        ...(args.days ? { days: args.days } : {}),
      }),
  },
  {
    name: 'price_store_fields',
    description:
      'The price field catalog: for every store with its own reader, which typed prices, metrics, offers, product facts ' +
      'and store-specific extras are tracked, plus its limits (what needs a click, a login or an app). `meta.generic` is ' +
      'the fallback every other site is read with. Read-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/price-store-fields', {}),
  },
];
