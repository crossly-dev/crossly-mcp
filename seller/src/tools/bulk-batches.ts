import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const ROUTE_DESC =
  'How items are identified: "market" matches each item to a Crossly Market catalog row by its printed identifier ' +
  '(set code + number, style code, barcode) or by image; "magic" has Magic List write each listing from the photos ' +
  '(for goods with no catalog row); "auto" picks by the batch preset (cards/sneakers/vinyl/LEGO → market, clothing and ' +
  'everything else → magic; a Market miss falls through to Magic List).';

const PRESET_DESC =
  'What is being scanned: pokemon, tcg, sports_cards, sneakers, clothing, vinyl, lego, collectibles, electronics, other. ' +
  'Card presets expect 2 photos per item (front, back).';

const DEST_DESC =
  'Publish destinations: "crossly" (Crossly Market) and/or connected marketplace platform ids (e.g. "ebay", "poshmark").';

const id = (k: string, what: string) => ({ [k]: { type: 'string', description: what } });

export const bulkBatchTools: ToolDef[] = [
  {
    name: 'list_bulk_batches',
    operation: 'listBulkBatches',
    description: 'List recent bulk list batches (newest first) with stage, status, preset and item counts.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: 'How many, 1-100. Defaults to 25.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/bulk-batches', { limit: args.limit }),
  },
  {
    name: 'get_bulk_batch',
    operation: 'getBulkBatch',
    description:
      'Get one bulk batch with every item in capture order (photos, status, match, title, price, quantity) and the ' +
      'Crossly Market catalog rows they matched. Item status needs_review / unmatched / failed = needs the seller; ' +
      'resolved / drafted = ready to publish; published = a listing now (listingId).',
    inputSchema: {
      type: 'object',
      properties: id('id', 'UUID of the batch, from list_bulk_batches.'),
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/bulk-batches/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'create_bulk_batch',
    operation: 'createBulkBatch',
    description:
      'Open an empty bulk list batch for a preset, then add items with add_bulk_item (each item = all photos of one ' +
      'thing), then identify_bulk_batch, review, and publish_bulk_batch. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', description: PRESET_DESC },
        identifyRoute: { type: 'string', enum: ['market', 'magic', 'auto'], description: ROUTE_DESC },
        destinations: { type: 'array', items: { type: 'string' }, description: DEST_DESC },
        options: {
          type: 'object',
          description:
            'Batch settings: condition, pricingRule {percentOfMarket, floorCents, ceilingCents, roundToCents}, ' +
            'grouping ("manual"|"fixed"), photosPerItem, magicMode ("off"|"auto"|"review_all"; auto only ever creates drafts).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['preset'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/bulk-batches', body, idempotencyKey);
    },
  },
  {
    name: 'update_bulk_batch',
    operation: 'updateBulkBatch',
    description:
      'Change a batch\'s settings (preset, identifyRoute, destinations, options — merged), or set stage "identify" when ' +
      'capture is done. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...id('id', 'UUID of the batch.'),
        preset: { type: 'string', description: PRESET_DESC },
        identifyRoute: { type: 'string', enum: ['market', 'magic', 'auto'], description: ROUTE_DESC },
        destinations: { type: 'array', items: { type: 'string' }, description: DEST_DESC },
        options: { type: 'object', description: 'Settings merged into the stored ones (see create_bulk_batch).' },
        stage: {
          type: 'string',
          enum: ['capture', 'identify', 'review'],
          description: 'Where the batch is in the flow.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const {
        id: batchId,
        idempotencyKey,
        ...body
      } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPatch(`/v1/bulk-batches/${encodeURIComponent(batchId)}`, body, idempotencyKey);
    },
  },
  {
    name: 'add_bulk_item',
    operation: 'createBulkBatchItem',
    description:
      'Add one item to a batch: every photo of it (already-uploaded URLs), primary first. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...id('batchId', 'UUID of the batch.'),
        imageUrls: {
          type: 'array',
          items: { type: 'string' },
          description: '1-24 photo URLs of this ONE item, primary first.',
        },
        backImageUrl: { type: 'string', description: 'The back of a card, when not in imageUrls.' },
        title: { type: 'string', description: 'Optional seller title; Magic List uses it as a hint.' },
        identifyRoute: {
          type: 'string',
          enum: ['market', 'magic', 'auto'],
          description: 'Per-item override of the batch route.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['batchId', 'imageUrls'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { batchId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        batchId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/bulk-batches/${encodeURIComponent(batchId)}/items`, body, idempotencyKey);
    },
  },
  {
    name: 'identify_bulk_batch',
    operation: 'createBulkBatchIdentify',
    description:
      "Identify a batch's items in the background (Crossly Market match, Magic List, or auto), then poll get_bulk_batch. " +
      'Omit itemIds for every item not yet identified; pass itemIds + route to re-route chosen items (e.g. send ' +
      'low-confidence Market items to Magic List). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...id('batchId', 'UUID of the batch.'),
        route: { type: 'string', enum: ['market', 'magic', 'auto'], description: ROUTE_DESC },
        itemIds: { type: 'array', items: { type: 'string' }, description: 'Only these items (UUIDs).' },
        magicMode: {
          type: 'string',
          enum: ['off', 'auto', 'review_all'],
          description:
            'Magic List auto-match: "auto" drafts confident matches itself (drafts only, never published); else every item waits for review.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['batchId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { batchId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        batchId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/bulk-batches/${encodeURIComponent(batchId)}/identify`, body, idempotencyKey);
    },
  },
  {
    name: 'update_bulk_item',
    operation: 'updateBulkBatchItem',
    description:
      'Correct one bulk item: pick a catalog match (skuId/variantId), set title, price (cents), quantity, condition, cost, ' +
      'photos, or status "skipped"/"resolved"; attach a Magic List draft (magicDraftId). Published items are not editable.',
    inputSchema: {
      type: 'object',
      properties: {
        ...id('id', 'UUID of the item, from get_bulk_batch.'),
        skuId: { type: 'string', description: 'Crossly Market catalog sku UUID (null clears).' },
        variantId: { type: 'string', description: 'Catalog variant UUID.' },
        title: { type: 'string', description: "The listing title; beats the catalog's or Magic List's." },
        priceCents: { type: 'number', description: 'Asking price in CENTS (integer), e.g. 1999 = $19.99.' },
        quantity: { type: 'number', description: 'Units to list, 1-9999.' },
        condition: {
          type: 'string',
          description: 'Condition, e.g. new, like_new, good, fair, poor (cards: NM, LP, MP...).',
        },
        costBasisCents: { type: 'number', description: 'What the seller paid per unit, in CENTS (integer).' },
        imageUrls: {
          type: 'array',
          items: { type: 'string' },
          description: 'Replace the photos, primary first (also moves photos between items).',
        },
        status: {
          type: 'string',
          enum: ['resolved', 'skipped'],
          description: '"skipped" drops the item from publish; "resolved" puts a skipped catalog-matched item back.',
        },
        magicDraftId: {
          type: 'string',
          description: 'A Magic List draft UUID made for this item; makes it ready to publish.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const {
        id: itemId,
        idempotencyKey,
        ...body
      } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPatch(`/v1/bulk-batches/items/${encodeURIComponent(itemId)}`, body, idempotencyKey);
    },
  },
  {
    name: 'bulk_edit_bulk_items',
    operation: 'createBulkBatchItemBulk',
    description:
      'Set priceCents / quantity / condition / costBasisCents / status / identifyRoute on many items of one batch at once.',
    inputSchema: {
      type: 'object',
      properties: {
        ...id('batchId', 'UUID of the batch.'),
        itemIds: { type: 'array', items: { type: 'string' }, description: 'Item UUIDs (1-1000).' },
        patch: { type: 'object', description: 'Fields to set on every item.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['batchId', 'itemIds', 'patch'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { batchId, idempotencyKey, itemIds, patch } = args as Record<string, unknown> & {
        batchId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/bulk-batches/${encodeURIComponent(batchId)}/items/bulk`, { itemIds, patch }, idempotencyKey);
    },
  },
  {
    name: 'publish_bulk_batch',
    operation: 'createBulkBatchPublish',
    description:
      "Publish a batch's ready items (resolved / drafted). Default: drafts only. live=true also lists them on the " +
      'destinations now (one tracked crosspost). An item matching a catalog row the seller already lists adds quantity ' +
      'to that listing instead of a twin (mergeDuplicates, default true). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...id('batchId', 'UUID of the batch.'),
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Only these items; omit for every ready item.',
        },
        destinations: { type: 'array', items: { type: 'string' }, description: DEST_DESC },
        live: { type: 'boolean', description: 'true = publish now to destinations; false (default) = drafts only.' },
        mergeDuplicates: {
          type: 'boolean',
          description: 'Add quantity to an existing matching listing (default true).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['batchId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { batchId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        batchId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/bulk-batches/${encodeURIComponent(batchId)}/publish`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_bulk_item',
    operation: 'deleteBulkBatchItem',
    description: 'Remove one unpublished item from a batch.',
    inputSchema: {
      type: 'object',
      properties: { ...id('id', 'UUID of the item.'), ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(
        `/v1/bulk-batches/items/${encodeURIComponent(args.id as string)}`,
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'delete_bulk_batch',
    operation: 'deleteBulkBatch',
    description: 'Discard a batch. Listings it already produced stay.',
    inputSchema: {
      type: 'object',
      properties: { ...id('id', 'UUID of the batch.'), ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(`/v1/bulk-batches/${encodeURIComponent(args.id as string)}`, args.idempotencyKey as string | undefined),
  },
];
