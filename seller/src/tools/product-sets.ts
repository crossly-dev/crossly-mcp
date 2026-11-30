import { apiGet, apiPost, apiPatch, apiDelete } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const FILTERS_SCHEMA = {
  type: 'object',
  description:
    'Live filters (all optional, evaluated every time the set is used): search (title/SKU/tag text); statuses (draft/' +
    'active/sold/paused/archived); categories; brands; tags + tagsMatch (any|all); minPrice/maxPrice (DOLLARS, the ' +
    "listing's own price); listedOn / notListedOn (platform ids, live on any / none); stock (in_stock|out_of_stock); " +
    'minQuantity/maxQuantity; minAgeDays/maxAgeDays (days since created). A set with no filters is a hand-picked list.',
  properties: {
    search: { type: 'string' },
    statuses: { type: 'array', items: { type: 'string', enum: ['draft', 'active', 'sold', 'paused', 'archived'] } },
    categories: { type: 'array', items: { type: 'string' } },
    brands: { type: 'array', items: { type: 'string' } },
    tags: { type: 'array', items: { type: 'string' } },
    tagsMatch: { type: 'string', enum: ['any', 'all'] },
    minPrice: { type: 'number', description: 'Minimum listing price in DOLLARS.' },
    maxPrice: { type: 'number', description: 'Maximum listing price in DOLLARS.' },
    listedOn: { type: 'array', items: { type: 'string' } },
    notListedOn: { type: 'array', items: { type: 'string' } },
    stock: { type: 'string', enum: ['in_stock', 'out_of_stock'] },
    minQuantity: { type: 'integer' },
    maxQuantity: { type: 'integer' },
    minAgeDays: { type: 'integer' },
    maxAgeDays: { type: 'integer' },
  },
  additionalProperties: false,
} as const;

export const productSetTools: ToolDef[] = [
  {
    name: 'list_product_sets',
    operation: 'listProductSets',
    description: 'List your saved product sets with their live member counts. A set is a reusable, dynamically-evaluated group of listings other features (bulk actions, price rules, feeds, automations) can target by id.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/product-sets'),
  },
  {
    name: 'get_product_set',
    operation: 'getProductSet',
    description: "Get one product set's filters and pick counts by id.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Product set UUID.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/product-sets/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'get_product_set_members',
    operation: 'listProductSetMembers',
    description: 'Evaluate a set right now and return a page of its member listings (id, title, SKU, brand, price, status, available quantity, first image).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Product set UUID.' },
        page: { type: 'integer', minimum: 1, default: 1, description: '1-indexed page.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 50, description: 'Members per page (1-200).' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/product-sets/${encodeURIComponent(args.id as string)}/members`, { page: args.page, limit: args.limit }),
  },
  {
    name: 'create_product_set',
    operation: 'createProductSet',
    description: 'Create a product set from filters, explicit picked listingIds, or both. A set must have filters or picks (or both).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 100, description: 'Seller-facing name, 1-100 chars. Must be unique among your sets.' },
        description: { type: ['string', 'null'], maxLength: 500, description: 'Optional note.' },
        filters: FILTERS_SCHEMA,
        listingIds: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs to pick into the set explicitly.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/product-sets', body, idempotencyKey);
    },
  },
  {
    name: 'update_product_set',
    operation: 'updateProductSet',
    description: 'Update a set: rename, change its description, or REPLACE its filters (the whole filters object is replaced, not merged; pass null to clear). Does not touch explicit picks — use edit_product_set_members for those.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Product set UUID.' },
        name: { type: 'string', maxLength: 100, description: 'New name. Omit to leave unchanged.' },
        description: { type: ['string', 'null'], maxLength: 500, description: 'New optional note (max 500 chars); null clears it. Omit to leave unchanged.' },
        filters: FILTERS_SCHEMA,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPatch(`/v1/product-sets/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'edit_product_set_members',
    operation: 'createProductSetMember',
    description: 'Manage a set\'s explicit picks: add (pin listings in), exclude (pin out even when the filters match), remove (drop a pick, back to filters-only). Each is a list of listing UUIDs.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Product set UUID.' },
        add: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs to pin into the set.' },
        exclude: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs to pin OUT of the set.' },
        remove: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs whose explicit pick (in or out) to drop.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/product-sets/${encodeURIComponent(id)}/members`, body, idempotencyKey);
    },
  },
  {
    name: 'run_product_set_bulk_action',
    operation: 'createProductSetBulk',
    description: 'Run a bulk action against every listing currently in the set: delist, relist, or check-status. Optionally limit delist/relist to specific platforms. Returns a bulkJobId to track progress.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Product set UUID.' },
        action: { type: 'string', enum: ['delist', 'relist', 'check-status'], description: 'What to do to each member.' },
        platforms: { type: 'array', items: { type: 'string' }, description: 'For delist/relist: limit to these platform ids. Omit for all.' },
        confirmOverFreeQuota: { type: 'boolean', description: 'Relist only: proceed past the eBay free-listing quota (eBay charges per listing over).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'action'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/product-sets/${encodeURIComponent(id)}/bulk`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_product_set',
    operation: 'deleteProductSet',
    description: 'Delete a product set by id. Its id is also dropped from any channel inventory exclusion lists that named it. Listings themselves are untouched.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Product set UUID.' }, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/product-sets/${encodeURIComponent(args.id as string)}`, args.idempotencyKey as string | undefined),
  },
];
