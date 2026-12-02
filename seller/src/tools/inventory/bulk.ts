/** Bulk + CSV + id-list inventory tools, split from tools/inventory.ts (650-line limit); spread into `inventoryTools`. */
import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from '../types.js';

export const inventoryBulkToolDefs: ToolDef[] = [
  {
    name: 'inventory_bulk_archive',
    operation: 'createInventoryBulkArchive',
    description:
      'Bulk archive inventory items (soft delete — status=archived). Items disappear from active rollups but are preserved ' +
      'for analytics. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 50000,
          description:
            'Inventory item UUIDs (inventory_items.id) to archive, 1-50000 of them. Get the set from ' +
            'list_inventory_ids. Archiving only sets status="archived" — it does NOT delist anything, so items ' +
            'stay live and buyable on every marketplace until you delist them separately.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/inventory/bulk-archive', body, idempotencyKey);
    },
  },
  {
    name: 'inventory_bulk_delete',
    operation: 'createInventoryBulkDelete',
    description:
      'Bulk delete inventory items. Returns 409 when items are still linked to listings unless force=true; its details ' +
      'carry cascadeByPlatform/cascadeTotal — the LIVE marketplace listings deleteListings=true would END (e.g. 2,786 on ' +
      'eBay) — and deleteListingsDefault, what omitting deleteListings does for this seller (their saved setting). ' +
      'Before forcing, tell the user both outcomes in numbers and get an explicit choice; ending listings takes them off ' +
      'the marketplaces and cannot be undone from Crossly. Always pass deleteListings explicitly when forcing. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 50000,
          description:
            'Inventory item UUIDs (inventory_items.id) to delete permanently, 1-50000 of them. Get the set from ' +
            'list_inventory_ids. Any id still linked to a non-archived listing or an active platform listing is ' +
            'counted in the 409 `blockedCount` and nothing is deleted unless force=true.',
        },
        force: { type: 'boolean', default: false, description: 'Skip the linked-listings guard.' },
        deleteListings: {
          type: 'boolean',
          description:
            'true = also END every linked live marketplace listing (irreversible from Crossly); false = keep them live, ' +
            "only delink. Omitted = the seller's saved setting (see the 409's deleteListingsDefault). Pass it explicitly.",
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/inventory/bulk-delete', body, idempotencyKey);
    },
  },
  {
    name: 'list_inventory_facets',
    operation: 'getInventoryFacet',
    description:
      "Distinct brands + main categories across this user's inventory. Drives the filter chips on the inventory page.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/inventory/facets'),
  },
  {
    name: 'list_inventory_ids',
    operation: 'listInventoryIds',
    description:
      "Read-only. Returns the ids of every inventory item in the seller's account that matches the filters, with " +
      'no other fields and no paging, so a bulk action can be run on exactly that set (pass the ids to ' +
      'inventory_bulk_archive, inventory_bulk_labels, bulk_set_inventory_quantity and the other bulk inventory ' +
      'tools). Filters, all optional and combined with AND: status, search (title or brand, case-insensitive), ' +
      'category (a listing main category), platform (items with a listing on that marketplace) and labels. With no ' +
      'filter it returns every item id. Use list_inventory to see the items themselves.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          description: 'Exact lifecycle status to match — "active", "sold" or "archived". Omit to match every status.',
        },
        search: {
          type: 'string',
          description:
            'Case-insensitive substring (SQL ILIKE %term%) matched against the item title OR the brand. Omit for no ' +
            'text filter.',
        },
        category: {
          type: 'string',
          description:
            'Exact main-category name. Category is a LISTING fact in Crossly, so this keeps items that have at least ' +
            'one listing whose category.main equals this string exactly.',
        },
        platform: {
          type: 'string',
          description:
            'Platform slug — "ebay", "poshmark", "mercari", "etsy", … Keeps only items that have a platform-listing ' +
            'row on that platform for this seller, in ANY status (so sold and delisted rows still match).',
        },
        labels: { type: 'string', description: 'Comma-separated label list.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/inventory/ids', {
        status: args.status,
        search: args.search,
        category: args.category,
        platform: args.platform,
        labels: args.labels,
      }),
  },
  {
    name: 'inventory_sku_exists',
    operation: 'getInventorySkuExist',
    description:
      "Check whether a SKU is already in use on this user's inventory. Returns { exists: boolean }. Use during " +
      'import flows or before create_inventory_item to dedupe.',
    inputSchema: {
      type: 'object',
      properties: {
        sku: {
          type: 'string',
          description:
            'The SKU string to look for. Exact, case-sensitive match, scoped to the calling seller only — another ' +
            "seller's identical SKU does not count as taken.",
        },
      },
      required: ['sku'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/inventory/sku-exists', { sku: args.sku }),
  },
  {
    name: 'import_inventory_csv',
    operation: 'createInventoryCsvImport',
    description:
      "Import a CSV into the seller's inventory. Rows whose `sku` matches an item they already have UPDATE " +
      'that item; rows without a usable SKU are ADDED as new items. That is the whole round-trip: export, edit, ' +
      'import back. If you strip or omit the sku column you will duplicate their catalog, so keep it. ' +
      'ALWAYS call once with dryRun=true first and show the seller the created/updated/skipped counts before ' +
      'committing - this endpoint can damage a whole catalog and a preview costs one call. ' +
      'On a row that UPDATES an item, a BLANK cell leaves that field unchanged - only filled-in cells are ' +
      "written (a blank quantity keeps the stock count). New rows count against the plan's monthly item " +
      'limit: the dry run reports capacity and skippedOverLimit, and rows past the limit are not imported. ' +
      'Columns: title + price (required for NEW items), quantity (new items default to 1), condition, brand, size, color, sku, cost_of_goods, ' +
      'description, images, category_main, category_sub, tags, notes, warehouse_location, storage_bin. ' +
      'Multi-value cells use ";". Rows carrying price/description/category also create a DRAFT listing - ' +
      'nothing is ever published by an import. Bad rows are skipped and reported with their spreadsheet line ' +
      'number, not fatal.',
    inputSchema: {
      type: 'object',
      properties: {
        csv: { type: 'string', description: 'The CSV text, header row included.' },
        dryRun: {
          type: 'boolean',
          description: 'Report what would happen without writing anything. Do this first.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['csv'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { csv, dryRun, idempotencyKey } = args as {
        csv: string;
        dryRun?: boolean;
        idempotencyKey?: string;
      };
      return apiPost('/v1/inventory/csv/import', { csv, dryRun }, idempotencyKey);
    },
  },
  {
    name: 'export_inventory_csv',
    operation: 'createInventoryCsvExport',
    description:
      "Export the seller's inventory as CSV text. Emits exactly the columns import_inventory_csv reads, so the " +
      'output can be edited and imported straight back. Pass itemIds to export a subset; omit for everything. ' +
      "Price, description and category come from each item's most recent listing.",
    inputSchema: {
      type: 'object',
      properties: {
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Inventory item UUIDs. Omit to export the whole inventory.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { itemIds } = args as { itemIds?: string[] };
      return apiPost('/v1/inventory/csv/export', itemIds?.length ? { itemIds } : {});
    },
  },
  {
    name: 'bulk_set_inventory_quantity',
    operation: 'createInventoryBulkQuantity',
    description:
      'Set, add to, or subtract from the stock on many inventory items at once, OR set a different stock on each ' +
      'item in one call. ' +
      'This is NOT just a column write - stock is mirrored by every marketplace the items are listed on, so ' +
      'the push fans out: live listings get the new quantity, anything dropping to 0 is DELISTED before someone ' +
      'can buy air, and anything rising from 0 reactivates or raises a restock prompt. ' +
      "Two forms, never both: ids + mode + value (mode='set' means 'this many are on the shelf'; increase/decrease " +
      'adjust by the value; a decrease is floored at 0), or items=[{id, quantity}] to set each item to its own ' +
      'number (mode is "set"; up to 5000 items, each id once). ' +
      'The numbers change immediately and the returned bulkJobId tracks the marketplace push. `skipped` counts ' +
      "ids that did not move (already at that number, or not this seller's). " +
      'Confirm the count with the seller before running this over a large selection - it changes what buyers see.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          description: 'Inventory item UUIDs (with mode + value). Get them from list_inventory or the ids endpoint.',
        },
        mode: {
          type: 'string',
          enum: ['set', 'increase', 'decrease'],
          description: "'set' assigns the number; the others adjust by it. With items, only 'set' (the default).",
        },
        value: { type: 'number', description: 'Non-negative whole number, applied to every id (with ids).' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Inventory item UUID.' },
              quantity: { type: 'number', description: 'Its new available stock: a non-negative whole number.' },
            },
            required: ['id', 'quantity'],
            additionalProperties: false,
          },
          description: 'A stock per item, instead of ids + value: 1-5000 entries, each id once.',
        },
        syncMarketplaces: {
          type: 'boolean',
          description: 'False changes Crossly only and leaves live listings alone. Defaults to true.',
        },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { ids, mode, value, items, syncMarketplaces, idempotencyKey } = args as {
        ids?: string[];
        mode?: string;
        value?: number;
        items?: Array<{ id: string; quantity: number }>;
        syncMarketplaces?: boolean;
        idempotencyKey?: string;
      };
      // The api refuses a body mixing the forms (400 naming both), so pass exactly what the caller sent.
      const body = items
        ? {
            mode: mode ?? 'set',
            items,
            ...(ids ? { ids } : {}),
            ...(value !== undefined ? { value } : {}),
            syncMarketplaces,
          }
        : { ids, mode, value, syncMarketplaces };
      return apiPost('/v1/inventory/bulk-quantity', body, idempotencyKey);
    },
  },
];
