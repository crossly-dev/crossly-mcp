import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

const TYPES = [
  'inventory',
  'listings',
  'orders',
  'sales',
  'customers',
  'conversations',
  'offers',
  'shipments',
  'returns',
];

export const searchTools: ToolDef[] = [
  {
    name: 'search',
    operation: 'getSearch',
    description:
      "Search everything in the seller's business with ONE query: inventory, listings, orders, sales, customers, " +
      'inbox conversations, offers, shipments and returns. Use it FIRST when the user mentions a thing by an ' +
      'identifier: an order number, a tracking number, a SKU, a barcode (UPC/EAN/ISBN), a buyer email or handle, ' +
      'a marketplace listing id, or a pasted listing URL (eBay, Poshmark, Mercari, Etsy, …).\n\n' +
      'Results are grouped by type, best group first; `top` is the single best hit. Each hit says WHY it matched ' +
      '(`matched`: sku, tracking, order_id, email, url, title, …) and has a `score` 0–1: exact identifiers score 1, ' +
      'prefixes ~0.8, fuzzy title / brand / buyer-name matches at most 0.7 — so a score of 1 is the thing, and ' +
      'anything below 0.7 is a guess worth confirming with the user.\n\n' +
      'Operators narrow the query: `sku:ABC-1`, `order:123`, `buyer:jane`, `tracking:1Z…`, `in:orders`, ' +
      '`status:sold`, `platform:ebay`. Groups the token has no read scope for are left out (not an error). ' +
      'Follow up with the matching get_* tool using the hit `id`.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'What to search for; operators allowed.', maxLength: 300 },
        types: {
          type: 'array',
          items: { type: 'string', enum: TYPES },
          description: 'Only these groups. Omit to search all.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 5, description: 'Hits per group.' },
      },
      required: ['q'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/search', {
        q: args.q,
        types: Array.isArray(args.types) ? (args.types as string[]).join(',') : undefined,
        limit: args.limit,
      }),
  },
];
