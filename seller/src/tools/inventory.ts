import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { inventoryArchiveToolDefs } from './inventory/archive.js';
import { inventoryBulkToolDefs } from './inventory/bulk.js';
import { inventoryLabelToolDefs } from './inventory/labels.js';
import { IDEMPOTENCY_PROP, PAGINATION_PROPS, ToolDef } from './types.js';

/** Where the item comes from and what it costs: recorded by an app that sells it through Crossly as a channel.
 *  Crossly never orders from the supplier; the source decides which marketplaces allow the item (dropship policy). */
const SUPPLIER_PROPS = {
  costBasisCents: { type: ['integer', 'null'], minimum: 0, description: 'What one unit costs you, in cents (net profit uses it).' },
  supplier: {
    type: ['object', 'null'],
    description:
      'Supplier source. kind "retailer" (Walmart, Amazon...) or "wholesale"; undeclared = retailer. Retail-sourced items '
      + 'never crosspost to marketplaces that ban dropshipping (eBay allows wholesale only; Poshmark, Mercari, Depop, Etsy, '
      + 'Grailed, Facebook ban it). null clears it.',
    properties: {
      name: { type: 'string', maxLength: 80 },
      kind: { type: 'string', enum: ['retailer', 'wholesale'] },
      productUrl: { type: 'string', format: 'uri' },
      productId: { type: 'string' },
      sku: { type: 'string' },
      handlingTimeDays: { type: 'integer', minimum: 0, maximum: 30, description: 'Becomes the listing handling time.' },
      shipFromRegion: { type: 'string', description: 'ISO 3166 country, optionally -region: "US", "US-CA", "CN".' },
    },
    required: ['name'],
    additionalProperties: false,
  },
};

export const inventoryTools: ToolDef[] = [
  {
    name: 'list_inventory',
    description:
      "List the seller's inventory items (the source-of-truth catalog, separate from per-platform listings). " +
      "Use this to find an item by title, get its ID for crossposting, or audit what's in stock. " +
      'Filter by status="active"|"sold"|"archived" or a free-text search. Returns paginated rows with ' +
      'defaultTitle, defaultPrice, brand, size, condition, images, quantity, createdAt.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PAGINATION_PROPS,
        search: {
          type: 'string',
          description: 'Free-text match against title/description. Omit to list everything.',
        },
        status: {
          type: 'string',
          enum: ['active', 'sold', 'archived'],
          description: 'Filter by lifecycle status. Most users only care about "active".',
        },
        kind: {
          type: 'string',
          enum: ['physical', 'web3'],
          description: 'Physical goods or Web3 assets (NFTs synced from a linked wallet). Omit for both.',
        },
        platforms: {
          type: 'string',
          description: 'Comma-separated marketplaces, e.g. "ebay,vinted": items with an active listing on any of them.',
        },
        platformMode: {
          type: 'string',
          enum: ['listed', 'not_listed'],
          description:
            '"not_listed" inverts platforms: items live on NONE of them (what still needs crossposting there).',
        },
        sku: {
          type: 'string',
          description: 'Exact SKU match: find the row a supplier product maps to.',
        },
        updatedSince: {
          type: 'string',
          description:
            'ISO 8601 date-time. Only rows created or changed at or after it, oldest change first: a sync cursor. '
            + 'Poll with the updatedAt of the last row you saw.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/inventory', {
        page: args.page,
        limit: args.limit,
        search: args.search,
        status: args.status,
        kind: args.kind,
        platforms: args.platforms,
        platformMode: args.platformMode,
        sku: args.sku,
        updatedSince: args.updatedSince,
      }),
  },
  {
    name: 'merge_inventory_items',
    description:
      'Merge inventory items that are the SAME physical item into one - e.g. an import from two marketplaces ' +
      'created one item per platform for a single ring. The kept item gets every listing link, sale, order and ' +
      'conversation; the others are archived (never deleted). Stock is NOT added together: one item listed ' +
      'twice is still one item. Ask the seller which item to keep.',
    inputSchema: {
      type: 'object',
      properties: {
        keepItemId: { type: 'string', description: 'UUID of the inventory item that survives.' },
        mergeItemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'UUIDs of the items folded into it and archived. Must not include the keeper.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['keepItemId', 'mergeItemIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { keepItemId, mergeItemIds, idempotencyKey } = args as {
        keepItemId: string;
        mergeItemIds: string[];
        idempotencyKey?: string;
      };
      return apiPost('/v1/inventory/merge', { keepItemId, mergeItemIds }, idempotencyKey);
    },
  },
  {
    name: 'get_inventory_item',
    description:
      'Fetch one inventory item by its UUID, plus every platform-listing row attached to it ' +
      "(so you can see which marketplaces it's currently live on, their per-platform IDs, and their URLs). " +
      'Use this before deciding to crosspost (to know which platforms are already covered) or before editing.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Inventory item UUID. Get this from list_inventory.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/inventory/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'create_inventory_item',
    description:
      "Add a new item to the seller's catalog. This does NOT list it on any marketplace — call crosspost_listing " +
      'afterward with the returned id. Required: defaultTitle. Recommended: defaultPrice, brand, size, condition, ' +
      'images (array of public URLs). Returns the created row with its UUID.',
    inputSchema: {
      type: 'object',
      properties: {
        defaultTitle: {
          type: 'string',
          maxLength: 140,
          description: 'Item title used as the default across platforms.',
        },
        defaultDescription: {
          type: 'string',
          maxLength: 8000,
          description:
            'Long-form item description, max 8000 chars. In Crossly a description is a LISTING fact (one item can read ' +
            'differently on eBay than on Poshmark), so the canonical copy lives on the listing — set it with ' +
            'create_listing/update_listing rather than relying on this.',
        },
        defaultPrice: {
          type: 'number',
          description:
            'Asking price in US DOLLARS as a decimal, e.g. 45.99 — NOT cents. Fields ending in `Cents` elsewhere in this API are integer cents; do not mix them up.',
        },
        originalPrice: {
          type: 'number',
          description:
            'Original/MSRP in US DOLLARS as a decimal, e.g. 120.00 — NOT cents. Used only for "X% off" displays; it is never charged.',
        },
        brand: {
          type: 'string',
          maxLength: 80,
          description:
            'Brand/maker as free text, max 80 chars, e.g. "Patagonia". Stored verbatim — each platform matches it to ' +
            'its own brand picker at publish time.',
        },
        size: {
          type: 'string',
          maxLength: 40,
          description:
            'Size exactly as the seller writes it, max 40 chars, e.g. "M", "10.5", "32x30". Free text, no unit or ' +
            'sizing-system validation.',
        },
        condition: {
          type: 'string',
          maxLength: 40,
          description:
            'e.g. "new_with_tags", "like_new", "good", "fair". Each platform maps to its own enum at publish time.',
        },
        color: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Colors as free-text strings, e.g. ["black","cream"]. Defaults to [] when omitted; platforms that accept ' +
            'only one color take the first entry.',
        },
        category: {
          type: 'object',
          properties: {
            main: { type: 'string' },
            sub: { type: 'string' },
            sub2: { type: 'string' },
          },
          description: 'Hierarchical category. Free-form strings; the dispatcher maps to platform-specific IDs.',
        },
        tags: { type: 'array', items: { type: 'string' }, description: 'Hashtag/keyword list.' },
        labels: { type: 'array', items: { type: 'string' }, description: 'User-defined organisational labels.' },
        sku: {
          type: 'string',
          maxLength: 80,
          description:
            'Seller-chosen stock-keeping code, max 80 chars. Never generated for you and NOT uniqueness-enforced — ' +
            'call inventory_sku_exists first to avoid a duplicate. It is also the key import_inventory_csv matches ' +
            'on, so it is what makes the export → edit → re-import round trip update instead of duplicate.',
        },
        quantity: {
          type: 'integer',
          minimum: 0,
          default: 1,
          description:
            'Units on hand as a whole count (not a weight or a pack size). Minimum 0, defaults to 1. This is total ' +
            'stock; the server derives available/reserved/sold from it as orders arrive.',
        },
        images: {
          type: 'array',
          items: { type: 'string', format: 'uri' },
          description: 'Public HTTPS image URLs. First is the cover.',
        },
        notes: { type: 'string', maxLength: 8000, description: 'Private notes — never shown to buyers.' },
        weightLb: {
          type: 'number',
          minimum: 0,
          description: 'Package weight (pounds part) for dimensional-shipping box selection.',
        },
        weightOz: { type: 'number', minimum: 0, description: 'Package weight (ounces part).' },
        dimensionLIn: { type: 'number', minimum: 0, description: 'Package length in inches.' },
        dimensionWIn: { type: 'number', minimum: 0, description: 'Package width in inches.' },
        dimensionHIn: { type: 'number', minimum: 0, description: 'Package height in inches.' },
        ...SUPPLIER_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['defaultTitle'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/inventory', body, idempotencyKey);
    },
  },
  {
    name: 'update_inventory_item',
    description:
      "Edit an inventory item's defaults. Only the fields you pass are changed (PATCH semantics). " +
      'This updates the local catalog but does NOT propagate edits to live marketplace listings — ' +
      'use update_listing for that. Pass an idempotencyKey if you may retry.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            'Inventory item UUID (inventory_items.id) — the `id` from list_inventory or get_inventory_item. Must belong to the calling seller or the call 404s.',
        },
        defaultTitle: {
          type: 'string',
          maxLength: 140,
          description:
            'Replacement item NAME, max 140 chars. This is how the seller identifies the physical thing (it backs ' +
            'inventory search and CSV re-import matching); it does NOT rewrite the titles of live marketplace ' +
            'listings — use update_listing for those.',
        },
        defaultDescription: {
          type: 'string',
          maxLength: 8000,
          description:
            'Replacement description, max 8000 chars. Descriptions are a listing fact in Crossly, so editing it here ' +
            'changes no live marketplace copy — use update_listing for what buyers read.',
        },
        defaultPrice: {
          type: 'number',
          description:
            'In DOLLARS as a decimal, e.g. 45.99 — this column is decimal(10,2), NOT cents. Other Crossly fields ending in `Cents` are integers of cents; do not mix them up.',
        },
        originalPrice: {
          type: 'number',
          description:
            'In DOLLARS as a decimal, e.g. 45.99 — this column is decimal(10,2), NOT cents. Other Crossly fields ending in `Cents` are integers of cents; do not mix them up.',
        },
        brand: {
          type: 'string',
          description:
            'Replacement brand as free text, max 80 chars. Omit to leave the current brand alone (PATCH semantics).',
        },
        size: {
          type: 'string',
          description:
            'Replacement size string, max 40 chars, e.g. "M" or "10.5". Free text — no sizing-system validation.',
        },
        condition: {
          type: 'string',
          description:
            'Replacement condition slug, max 40 chars — e.g. "new_with_tags", "like_new", "good", "fair". Each platform maps it to its own condition enum at publish time.',
        },
        color: {
          type: 'array',
          items: { type: 'string' },
          description:
            'REPLACES the whole color array — not merged. Pass every color you want to keep; [] clears them.',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'REPLACES the whole hashtag/keyword array — not merged. Pass the full list; [] clears it.',
        },
        labels: {
          type: 'array',
          items: { type: 'string' },
          description:
            'REPLACES the whole label array — not merged. For add/remove semantics across many items use inventory_bulk_labels instead.',
        },
        sku: {
          type: 'string',
          description:
            'Replacement stock-keeping code, max 80 chars. Changing it breaks the CSV round-trip match for this item: ' +
            'a later import_inventory_csv still carrying the OLD sku will add a duplicate rather than update.',
        },
        quantity: {
          type: 'integer',
          minimum: 0,
          description:
            'New total units on hand, a whole count of 0 or more. NOTE: this writes the Crossly row ONLY — it does not ' +
            'push the new stock to live marketplace listings and will not delist at 0. Use ' +
            'bulk_set_inventory_quantity when the change has to reach the marketplaces.',
        },
        images: {
          type: 'array',
          items: { type: 'string', format: 'uri' },
          description: 'REPLACES the whole image array — not merged. Public HTTPS URLs; the first is the cover photo.',
        },
        notes: {
          type: 'string',
          maxLength: 8000,
          description:
            'Replacement private notes, max 8000 chars. Seller-only — never shown to buyers and never pushed to a marketplace.',
        },
        weightLb: { type: 'number', minimum: 0, description: 'Package weight (pounds part).' },
        weightOz: { type: 'number', minimum: 0, description: 'Package weight (ounces part).' },
        dimensionLIn: { type: 'number', minimum: 0, description: 'Package length in inches.' },
        dimensionWIn: { type: 'number', minimum: 0, description: 'Package width in inches.' },
        dimensionHIn: { type: 'number', minimum: 0, description: 'Package height in inches.' },
        ...SUPPLIER_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPatch(`/v1/inventory/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'archive_inventory_item',
    description:
      'Soft-delete (archive) an inventory item — it disappears from the active catalog but is preserved for ' +
      'analytics. Does NOT delist active marketplace listings; call delist for that first if needed. ' +
      'Safe to retry with the same idempotencyKey.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Inventory item UUID.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(`/v1/inventory/${encodeURIComponent(args.id as string)}`, args.idempotencyKey as string | undefined),
  },
  {
    name: 'get_inventory_activity',
    description:
      'List the activity log for an inventory item — created/sold/edited/quantity-changed/etc. Useful for ' +
      'debugging "why does this look weird?" or building an item history view.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Inventory item UUID.' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 50,
          description:
            'Max events to return, 1-100, default 50. Newest first; there is no cursor, so raise this rather than paging.',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/inventory/${encodeURIComponent(args.id as string)}/activity`, {
        limit: args.limit,
      }),
  },

  // ── Bulk inventory operations + label management ───────────────────────
  ...inventoryBulkToolDefs,
  ...inventoryArchiveToolDefs,
  ...inventoryLabelToolDefs,
];
