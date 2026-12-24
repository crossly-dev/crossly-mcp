import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Product-data sourcing (docs/PRICE-DATA-DEPTH.md): a listing-ready draft from the canonical product facts, and the
 * export of the seller's own watched products' depth data.
 */
export const priceFactsLookupTools: ToolDef[] = [
  {
    name: 'price_facts_lookup',
    description:
      'A listing-ready draft for an item Crossly already has product data for: title (<= 80 chars), brand, description ' +
      '(bullets then description), https image urls, category path, weight in grams, dimensions in mm, a condition ' +
      'suggestion, colour / size / material, identifiers (gtins, mpn, sku, model) and the store each field came from ' +
      '(provenance). Pass exactly one of `gtin`, `mpn` with `brand`, or `url`. 404 when there is no data yet (nothing ' +
      'is fetched on the spot). No money fields (any price is cents elsewhere). Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        gtin: { type: 'string', maxLength: 40, description: 'UPC / EAN / GTIN barcode, 8, 12, 13 or 14 digits.' },
        mpn: { type: 'string', maxLength: 80, description: 'Manufacturer part number. Needs `brand`.' },
        brand: { type: 'string', maxLength: 120, description: 'Brand name. Only together with `mpn`.' },
        url: { type: 'string', maxLength: 2000, description: 'An https product page link of a supported store.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-history/facts/lookup', {
        ...(args.gtin ? { gtin: args.gtin } : {}),
        ...(args.mpn ? { mpn: args.mpn } : {}),
        ...(args.brand ? { brand: args.brand } : {}),
        ...(args.url ? { url: args.url } : {}),
      }),
  },
  {
    name: 'price_depth_export',
    description:
      "Export the depth data of the seller's own watched products (price stats per type and store, metrics, estimated " +
      'sales, canonical facts) as CSV or NDJSON text. Returns { filename, format, rowCount, truncated, content }. Up to ' +
      '100 watched products; `truncated` says more were left out. Prices are integer cents in NDJSON and formatted ' +
      'text in CSV. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['csv', 'ndjson'], description: 'File format. Default csv.' },
        listId: {
          type: 'string',
          format: 'uuid',
          description: 'Export only this list (from price_lists_list). Omit for every watch.',
        },
        days: {
          type: 'integer',
          enum: [7, 30, 90, 180, 365, 730, 1095],
          description: 'Window in days (1095 = all). Default 90.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-lists/export-depth', {
        ...(args.format ? { format: args.format } : {}),
        ...(args.listId ? { listId: args.listId } : {}),
        ...(args.days ? { days: args.days } : {}),
      }),
  },
];
