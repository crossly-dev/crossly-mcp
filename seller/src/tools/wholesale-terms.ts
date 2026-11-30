import { apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';
import { CASCADE_TERMS } from './wholesale-store.js';

/**
 * Wholesale trade terms, setup and taxonomy over /v1/wholesale (docs/TRADE-PLATFORM.md W1): the setup checklist,
 * ships-from validation, the category taxonomy, the resolved-terms preview and bulk catalog item edits. Reads need
 * wholesale:read, writes wholesale:write.
 */
const enc = encodeURIComponent;
type Args = Record<string, unknown> & { idempotencyKey?: string };
const none = { type: 'object', properties: {}, additionalProperties: false } as const;

const ITEM_ROW = {
  wholesalePriceCents: { type: ['integer', 'null'], minimum: 0, description: "Trade price in CENTS; null = the listing's own price." },
  minOrderQuantity: { type: ['integer', 'null'], minimum: 1, description: 'MOQ; null = inherit from the catalog.' },
  casePack: { type: ['integer', 'null'], minimum: 1, description: 'Units per case; null = inherit.' },
  restockEta: { type: ['string', 'null'], description: 'Back-in-stock date YYYY-MM-DD; null clears.' },
  ...CASCADE_TERMS,
};

export const wholesaleTermsTools: ToolDef[] = [
  {
    name: 'get_wholesale_setup_steps',
    operation: 'listWholesaleSetupSteps',
    description: 'The wholesale setup checklist for your store: profile, ships-from, payment, returns, a catalog with items, visibility chosen, live — each done or not. Scope wholesale:read.',
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/setup-steps`),
  },
  {
    name: 'validate_wholesale_ships_from',
    operation: 'createWholesaleProfileShipsFromValidate',
    description: 'Check a ships-from origin (postal code + country) with the shipping validator without saving it. Returns the normalized origin with its region, or 400 invalid_ships_from with the issues. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        postalCode: { type: 'string', description: 'Postal / ZIP code.' },
        country: { type: 'string', description: 'ISO 3166-1 alpha-2 country, e.g. "US".' },
        city: { type: ['string', 'null'], description: 'City (optional).' },
        region: { type: ['string', 'null'], description: 'State / province (optional; looked up from the postal code).' },
      },
      required: ['postalCode', 'country'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/wholesale/profile/ships-from/validate`, args),
  },
  {
    name: 'list_wholesale_categories',
    operation: 'getWholesaleCategory',
    description: 'The wholesale category taxonomy (groups and category ids). A catalog or trade profile takes up to 12 ids, or "other:<words>". Scope wholesale:read.',
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/categories`),
  },
  {
    name: 'preview_wholesale_terms',
    operation: 'getWholesaleTermPreview',
    description: 'The trade terms that apply — to one catalog item (catalogId + platformListingId), a catalog (catalogId) or the trade profile (neither) — each with where it comes from (item, catalog, profile, default), plus the return / payment / shipping policies they resolve to. Scope wholesale:read.',
    inputSchema: {
      type: 'object',
      properties: {
        catalogId: { type: 'string', description: 'Catalog id.' },
        platformListingId: { type: 'string', description: 'An item in that catalog.' },
        storefrontId: { type: 'string', description: 'The store (default: your default store).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/wholesale/terms/preview`, args as Record<string, unknown>),
  },
  {
    name: 'update_wholesale_catalog_items',
    operation: 'updateWholesaleCatalogItem',
    description: 'Change many items of one catalog at once: items[] sets each row (trade price, MOQ, case pack, lead time, max per order, backorder, restock date, verified-only, price visibility, preset ids); or platformListingIds + set applies the same values to each, set.pctOffRetailBps pricing each item that far below its retail price. null = inherit from the catalog. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        catalogId: { type: 'string', description: 'Catalog id.' },
        items: {
          type: 'array',
          maxItems: 500,
          items: {
            type: 'object',
            properties: { platformListingId: { type: 'string', description: 'The item.' }, ...ITEM_ROW },
            required: ['platformListingId'],
            additionalProperties: false,
          },
          description: 'Per-item values.',
        },
        platformListingIds: { type: 'array', items: { type: 'string' }, maxItems: 2000, description: 'Items to apply `set` to.' },
        set: {
          type: 'object',
          properties: {
            ...ITEM_ROW,
            pctOffRetailBps: { type: 'integer', minimum: 1, maximum: 9500, description: 'Trade price = retail minus this many basis points.' },
          },
          additionalProperties: false,
          description: 'The same values for every id in platformListingIds.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['catalogId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { catalogId, idempotencyKey, ...body } = args as Args & { catalogId: string };
      return apiPatch(`/v1/wholesale/catalogs/${enc(catalogId)}/items`, body, idempotencyKey);
    },
  },
];
