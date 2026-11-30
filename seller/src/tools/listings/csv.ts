import { apiGet, apiPost, apiPut } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/**
 * Listings CSV round trip (/v1/listings/csv/*): export with the seller's own columns, import back by Id.
 *
 * No `operation` yet: the generated operation table (src/generated/, from the published OpenAPI) gains these routes
 * on the next `generate` lane run, and the tools declare them then.
 */
const COLUMNS_PROP = {
  type: 'array',
  minItems: 1,
  maxItems: 300,
  items: {
    type: 'object',
    properties: {
      key: {
        type: 'string',
        description:
          'id, title, description, price, currency, sku, brand, condition, size, color, tags, category, quantity, ' +
          'status, weight_lb, weight_oz, length_in, width_in, height_in, photos, created_at, updated_at, or a ' +
          'marketplace column <platform>:status|url|price|listed_at (e.g. "ebay:price").',
      },
      header: { type: 'string', description: 'The header the file shows for it (rename freely, max 120 chars).' },
    },
    required: ['key', 'header'],
    additionalProperties: false,
  },
  description: 'Columns in order. Omit for every column (master + each connected marketplace).',
} as const;

const IMPORT_PROPS = {
  csv: { type: 'string', description: 'The CSV text, header row included (at most 1,000 data rows).' },
  mapping: {
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      'Header → column key, for headers that do not match a column by name ("" skips that column). ' +
      'Headers left out are matched automatically (the export\'s own headers always match).',
  },
} as const;

export const listingsCsv: ToolDef[] = [
  {
    name: 'listings_csv_columns',
    description:
      'List the columns a listings CSV export can carry (each with key, default header and how an import treats it: ' +
      'key / write / create (new rows only) / read_only) and the store\'s saved column presets.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/listings/csv/columns'),
  },
  {
    name: 'export_listings_csv',
    description:
      "Export the seller's listings as CSV text, with the columns and headers you choose: master fields, and per " +
      'connected marketplace its status, URL, price and listed date; photo URLs joined by "|", tags and colours by ";". ' +
      'Select rows with `filter` (the same query list_listings takes: status, platforms, search, tags, dates…) or ' +
      '`listingIds`. Keep the Id column if the file will be imported back: rows with an Id update that listing.',
    inputSchema: {
      type: 'object',
      properties: {
        filter: {
          type: 'object',
          additionalProperties: { type: ['string', 'number', 'boolean'] },
          description: 'The listings list query (page and limit ignored). Omit for every listing.',
        },
        listingIds: { type: 'array', items: { type: 'string' }, maxItems: 20000, description: 'Listing UUIDs.' },
        columns: COLUMNS_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { filter, listingIds, columns } = args as Record<string, unknown>;
      return apiPost('/v1/listings/csv/export', {
        ...(filter ? { filter } : {}),
        ...(Array.isArray(listingIds) && listingIds.length ? { listingIds } : {}),
        ...(Array.isArray(columns) && columns.length ? { columns } : {}),
      });
    },
  },
  {
    name: 'import_listings_csv',
    description:
      'Import a listings CSV. Rows WITHOUT an Id become new DRAFT listings (a title is required); rows WITH an Id ' +
      'update that listing, writing only the cells that differ (a blank cell or an unmapped column leaves the field ' +
      'as it is). A marketplace price column ("eBay price") sets that marketplace\'s own price. Status, URL and date ' +
      'columns are read only. Nothing is published. ALWAYS call with dryRun=true first and show the seller the ' +
      'creates / updates / unchanged counts and any row problems. A commit is ALL OR NOTHING: any row problem is a ' +
      '400 listing every problem (line + column) and nothing is written.',
    inputSchema: {
      type: 'object',
      properties: {
        ...IMPORT_PROPS,
        dryRun: { type: 'boolean', description: 'Check every row and report, writing nothing. Do this first.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['csv'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { csv, mapping, dryRun, idempotencyKey } = args as {
        csv: string;
        mapping?: Record<string, string>;
        dryRun?: boolean;
        idempotencyKey?: string;
      };
      const body = { csv, ...(mapping ? { mapping } : {}) };
      return dryRun
        ? apiPost('/v1/listings/csv/import/validate', body)
        : apiPost('/v1/listings/csv/import/commit', body, idempotencyKey);
    },
  },
  {
    name: 'save_listings_csv_presets',
    description:
      "Replace the store's saved listings CSV column presets (at most 20; names unique). Send the whole list: a preset " +
      'left out is removed; one without an id is created. Returns the saved presets.',
    inputSchema: {
      type: 'object',
      properties: {
        presets: {
          type: 'array',
          maxItems: 20,
          description: 'The whole list (at most 20, names unique): a preset left out is removed, one without an id is created.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Keep an existing preset by its id; omit for a new one.' },
              name: { type: 'string', description: 'Max 60 chars.' },
              columns: COLUMNS_PROP,
            },
            required: ['name', 'columns'],
            additionalProperties: false,
          },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['presets'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { presets, idempotencyKey } = args as { presets: unknown[]; idempotencyKey?: string };
      return apiPut('/v1/listings/csv/presets', { presets }, idempotencyKey);
    },
  },
];
