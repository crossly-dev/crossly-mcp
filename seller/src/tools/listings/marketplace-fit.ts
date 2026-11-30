import { apiPost } from '../../api.js';
import { ToolDef } from '../types.js';

/**
 * Marketplace fit (`listings.marketplace-fit`): which marketplace suits an item, from the seller's own results.
 * Ask before crossposting to pick where it will net most and sell fastest.
 */
export const listingsMarketplaceFit: ToolDef[] = [
  {
    name: 'get_marketplace_fit',
    description:
      "Rank the seller's marketplaces for listings (or a described item) from the seller's OWN results. Each row: " +
      'listPriceCents (per-platform override, else the seller\'s price rules), feeCents + feeSource (the platform\'s ' +
      'published fee table, the seller\'s own take rate there, or the flat rate), estNetCents, medianDaysToSell and ' +
      '30-day sellThrough there over the last 365 days for that category/brand, sampleSize, estimated (true when the ' +
      'category/brand had fewer than 5 sales there and the store-wide figures were used), score, recommended (top 3) ' +
      'and a plain-words reason. Best first; `recommended` lists the top 3 ids. Read-only. Crosspost to the picks ' +
      'with the crosspost tools.',
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Up to 200 listing UUIDs. Their prices, overrides, category and brand are used.',
        },
        categoryId: { type: 'string', description: 'Or describe the item: its master category (listings.category.main).' },
        brand: { type: 'string', description: 'The item brand (case-insensitive).' },
        price: { type: 'number', description: 'Price in DOLLARS, major units (49.5 = $49.50). With listingIds, replaces their prices.' },
        platforms: {
          type: 'array',
          items: { type: 'string' },
          description: 'Only these marketplaces (platform ids). Default: every marketplace the seller is connected to.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const body: Record<string, unknown> = {};
      for (const k of ['listingIds', 'categoryId', 'brand', 'price', 'platforms'] as const) {
        if (args[k] !== undefined) body[k] = args[k];
      }
      return apiPost('/v1/listings/marketplace-fit', body);
    },
  },
];
