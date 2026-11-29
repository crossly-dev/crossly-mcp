import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Store browsing (docs/TRADE-PLATFORM.md §D5): a store's live listings filtered the way its storefront "All items"
 * is, including the program chips (group buys, rentals, wholesale, members-only, deals, auction, live…). Read only.
 */
const enc = (v: unknown) => encodeURIComponent(String(v));
const PROGRAMS = [
  'on_sale', 'discount_eligible', 'code_eligible', 'group_buy_active', 'rentable', 'wholesale_available', 'loyalty_exclusive',
  'auction', 'live', 'buy_it_now', 'in_stock', 'low_stock', 'free_shipping', 'local_pickup', 'vault_held',
] as const;

export const storeTools: ToolDef[] = [
  {
    name: 'browse_store_listings',
    description:
      'A store\'s live listings by its slug, narrowed by tag, category, search text and program chips (every chip must ' +
      'hold: group_buy_active = a group buy is running, rentable = can be rented or leased, wholesale_available, ' +
      'loyalty_exclusive = members only, on_sale, free_shipping, auction, live…), sorted. Each card carries its program ' +
      'badges. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        storeSlug: { type: 'string', description: 'The store\'s slug (crossly.net/s/<slug>).' },
        programs: { type: 'array', items: { type: 'string', enum: [...PROGRAMS] }, description: 'Program chips; all must hold.' },
        tag: { type: 'string', description: 'Only listings with this store tag (a tag name the store uses, up to 60 characters).' },
        category: { type: 'string', description: "Only listings in this category (its slug, as the store's category filter shows it)." },
        q: { type: 'string', description: 'Search text.' },
        sort: {
          type: 'string',
          enum: ['newest', 'price_asc', 'price_desc', 'popular', 'title'],
          description:
            'newest: most recently listed first (default). price_asc / price_desc: by price, low or high first. ' +
            'popular: most viewed and saved first. title: A to Z.',
        },
        limit: { type: 'number', minimum: 1, maximum: 100, description: 'Page size, 1-100 (default 60).' },
        offset: { type: 'number', minimum: 0, description: 'How many listings to skip, for paging.' },
      },
      required: ['storeSlug'],
      additionalProperties: false,
    },
    handler: (args) => {
      const programs = Array.isArray(args.programs) ? (args.programs as string[]) : [];
      return apiGet(`/v1/buyer/stores/${enc(args.storeSlug)}/listings`, {
        tag: args.tag,
        category: args.category,
        q: args.q,
        sort: args.sort,
        f: programs.length ? programs.join(',') : undefined,
        limit: args.limit,
        offset: args.offset,
      });
    },
  },
];
