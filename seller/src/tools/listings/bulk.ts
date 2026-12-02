import { apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';
import { CHANNEL_LISTING_PROPS } from './channel-fields.js';
import {
  BULK_CROSSPOST_OPTION_PROPS,
  BULK_DELIST_PLATFORMS_PROP,
  BULK_FILTERS_PROP,
  BULK_LISTING_IDS_PROP,
  EBAY_QUOTA_PROP,
} from './_shared.js';
import { BULK_UPDATES_PROP } from './bulk-update-ops.js';

export const listingsBulk: ToolDef[] = [
  {
    name: 'bulk_create_listings',
    operation: 'createListingBulk',
    description:
      'Create up to 50 listings in one call (a channel app pushing a catalogue). Each item is a crosspost_listing body ' +
      'plus a required clientReferenceId — your own id for the product. Items run independently and the reply has one ' +
      'result per item, in order: status created | existing | error (with the code the single create would give). ' +
      'existing means that clientReferenceId was already used for this seller: the listing is returned and nothing new ' +
      'is made, so retrying a failed or half-finished batch only creates what is missing.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            properties: {
              ...CHANNEL_LISTING_PROPS,
              clientReferenceId: { type: 'string', maxLength: 100, description: 'Your id for this listing (SKU / product id); the per-item idempotency key.' },
              platforms: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Marketplace slugs to crosspost to.' },
              data: { type: 'object', description: 'Listing fields { title, description, price, images, quantity, ... } as on crosspost_listing.' },
              inventoryItemId: { type: 'string', description: 'An existing inventory item to link.' },
              createInventoryItem: { type: 'boolean', description: 'Create the inventory item from `data` (use when no inventoryItemId).' },
            },
            required: ['clientReferenceId', 'platforms', 'data'],
          },
          description: 'The listings to create, at most 50.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['items'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk', body, idempotencyKey);
    },
  },
  {
    name: 'bulk_relist_listings',
    operation: 'createListingBulkRelist',
    description:
      'Bulk relist a selection across platforms. Posts the canonical listings + dispatches list jobs for each (listing, platform) ' +
      'pair. Body shape mirrors the web UI: { listingIds, platforms?, filters?, confirmOverFreeQuota? }. eBay free-tier quota + ' +
      'selling cap are checked synchronously and the call short-circuits with 402/409 before any fan-out. Pass an idempotencyKey ' +
      'on retries — this is one of the most expensive operations in the API.',
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs to relist.' },
        platforms: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional platform allowlist. Omit to relist on every platform that already has a row.',
        },
        filters: { type: 'object', description: 'Optional secondary filter narrowing the selection (status / price band / etc.).' },
        confirmOverFreeQuota: {
          type: 'boolean',
          description: 'Set true to opt into eBay overage fees when the selection exceeds free-listing tier.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-relist', body, idempotencyKey);
    },
  },
  {
    name: 'bulk_crosspost_listings',
    operation: 'createListingBulkCrosspost',
    description:
      'Bulk crosspost a selection to one or more NEW platforms (no delist phase). Unlike bulk-relist, this requires an explicit ' +
      '`platforms` array. Returns a bulkJobId you can poll for progress. eBay quota + selling-cap guards mirror bulk-relist. ' +
      'Always pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Master Crossly listing UUIDs to crosspost — the `id` from list_listings / list_listing_ids, '
            + 'NOT a platformListingId. At least one required and no upper bound here (unlike the other '
            + 'bulk endpoints, which cap at 50,000). Any id not owned by the caller fails the whole call '
            + 'with 404 not_found naming the offenders, before anything is dispatched.',
        },
        platforms: {
          type: 'array',
          items: { type: 'string' },
          description:
            'REQUIRED — the target marketplaces, e.g. ["poshmark","mercari","ebay"]. Platform ids come '
            + 'from the shared platform list (ebay, etsy, shopify, poshmark, mercari, depop, grailed, '
            + 'vinted, whatnot, vestiaire, facebook, offerup, curtsy, reverb, stockx, …). An empty array '
            + 'is a 400: unlike bulk-relist there is no "everywhere it already lives" default, because '
            + 'this endpoint opens NEW channels rather than refreshing existing ones.',
        },
        ...BULK_FILTERS_PROP,
        ...EBAY_QUOTA_PROP,
        ...BULK_CROSSPOST_OPTION_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds', 'platforms'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-crosspost', body, idempotencyKey);
    },
  },
  {
    name: 'preflight_bulk_crosspost',
    description:
      'Before bulk_crosspost_listings: per marketplace, whether the selection can go there and what fixes it. Each row has ' +
      'accountStatus (active | needs_login | not_connected), ready, action ({ kind: connect | login | fix, message, ' +
      'fixPath } when the whole marketplace is blocked, e.g. eBay\'s monthly selling cap), notice (a fee to accept: ' +
      'pass confirmOverFreeQuota), readyCount, and blocked listings with reason (missing_fields with the field labels, ' +
      'category_not_allowed, already_listed, no_title) and fixPath. Writes nothing and counts against no limit.',
    inputSchema: {
      type: 'object',
      properties: {
        ...BULK_LISTING_IDS_PROP,
        ...BULK_FILTERS_PROP,
        platforms: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 64,
          description: 'Marketplaces to check. Omit for every marketplace the seller has an account on, plus Crossly.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-crosspost/preflight', body, idempotencyKey);
    },
  },
  {
    name: 'bulk_delist_listings',
    operation: 'createListingBulkDelist',
    description:
      'Bulk delist a selection from platforms. Omit `platforms` to delist everywhere; supply an array to restrict. ' +
      'Returns a bulkJobId for progress polling. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...BULK_LISTING_IDS_PROP,
        ...BULK_DELIST_PLATFORMS_PROP,
        ...BULK_FILTERS_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-delist', body, idempotencyKey);
    },
  },
  {
    name: 'bulk_delete_listings',
    operation: 'createListingBulkDelete',
    description:
      'Bulk archive (soft-delete) a selection. Local listings go to status=archived inline; platform delists fan out via the ' +
      'coordinator queue and surface as a bulkJobId. Use this for "tidy up" actions; for irrecoverable deletes use ' +
      'bulk_hard_delete_listings. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...BULK_LISTING_IDS_PROP,
        ...BULK_DELIST_PLATFORMS_PROP,
        ...BULK_FILTERS_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-delete', body, idempotencyKey);
    },
  },
  {
    name: 'bulk_hard_delete_listings',
    operation: 'createListingBulkHardDelete',
    description:
      'Permanently delete archived (or sold) listings. Sales get soft-deleted with tombstones so the cookie-sales poller does ' +
      'not re-insert them. Refuses with 400/not_archived if any selected listing is still active — archive first via ' +
      'bulk_delete_listings. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Master Crossly listing UUIDs to destroy permanently, 1 to 50,000 — the `id` from '
            + 'list_listings, NOT a platformListingId. Archived and sold listings delete freely. If ANY '
            + 'is still live (active/draft/inactive) the call fails with 409 listings_live and deletes '
            + 'nothing — the error details say how many and on which marketplaces — unless allowLive is '
            + 'true. This is the irreversible path — the listing rows are gone, and their sales are '
            + 'tombstoned so the pollers cannot resurrect them.',
        },
        filters: {
          type: 'object',
          description:
            'Optional narrowing filters (same shape as the other bulk tools). Applied server-side: only '
            + 'ids that match are deleted.',
        },
        allowLive: {
          type: 'boolean',
          default: false,
          description:
            'true = also delete listings that are not archived/sold. Deleting NEVER delists: their '
            + 'marketplace copies stay live and Crossly stops tracking them (no sale sync, no auto-delist). '
            + 'To take them down too, use bulk_delete_listings (archive) instead. Only set this after the '
            + 'user has seen the 409 listings_live counts and confirmed.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-hard-delete', body, idempotencyKey);
    },
  },
  {
    name: 'bulk_update_listings',
    operation: 'createListingBulkUpdate',
    description:
      'Bulk field edit across a listing selection: text, price, condition, brand, category, size, colors, tags, quantity, ' +
      'cost, SKU, policy preset, package, offers, offer floor and one marketplace’s own price, each an independent op in ' +
      '`updates`. Master fields are written in one UPDATE and only the edited fields are pushed to the marketplaces; a ' +
      'per-marketplace price writes that marketplace’s override, never the master. Returns { updated, bulkJobId, ' +
      'changeSetId } (changeSetId undoes it). Run preview_bulk_update first on a large selection. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...BULK_LISTING_IDS_PROP,
        ...BULK_FILTERS_PROP,
        updates: BULK_UPDATES_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds', 'updates'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-update', body, idempotencyKey);
    },
  },
  {
    name: 'bulk_update_listing_rows',
    operation: 'createListingBulkUpdate',
    description:
      'Bulk field edit where each listing gets its OWN values (a spreadsheet save: a new price on one, a SKU on ' +
      'another): rows [{ id, fields }], where fields is the same op object as bulk_update_listings’s `updates` ' +
      '(e.g. { price: { action: "set", value: 24 }, sku: { set: "A-1" } }). At most 1000 rows; a listing may take ' +
      'several rows only for different fields (two marketplaces’ platformPrice). ' +
      'Rows with identical fields are written together; every row’s change is pushed to the marketplaces and logged. ' +
      'Returns { updated, rows: [{ id, status: updated | not_found | error, error? }], bulkJobIds, changeSetId } ' +
      '(changeSetId undoes the whole save). With stage: true nothing is written: the rows become a proposal the ' +
      'seller approves in Crossly (only set ops; returns the proposal, see apply_listing_proposal). Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          minItems: 1,
          maxItems: 1000,
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid', description: 'The listing id.' },
              fields: BULK_UPDATES_PROP,
            },
            required: ['id', 'fields'],
            additionalProperties: false,
          },
          description: 'One row per listing, each with its own ops.',
        },
        stage: {
          type: 'boolean',
          description: 'Stage the rows for the seller to approve instead of writing them (set ops only).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['rows'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, stage, ...body } = args as Record<string, unknown> & { idempotencyKey?: string; stage?: boolean };
      // Staged: the same rows become a proposal (POST /v1/listings/proposals { rows }); nothing is written yet.
      if (stage === true) return apiPost('/v1/listings/proposals', body, idempotencyKey);
      return apiPost('/v1/listings/bulk-update', body, idempotencyKey);
    },
  },
  {
    name: 'preview_bulk_update',
    description:
      'Preview a bulk_update_listings without writing anything: the first 20 listings with their before / after values, and ' +
      'how many listings a marketplace would refuse (title or description too long for it, a $0 price, an eBay ' +
      'auction’s price) with the reason and count per marketplace. Same body as bulk_update_listings. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        ...BULK_LISTING_IDS_PROP,
        ...BULK_FILTERS_PROP,
        updates: BULK_UPDATES_PROP,
      },
      required: ['listingIds', 'updates'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/listings/bulk-update/preview', args),
  },
  {
    name: 'bulk_check_listing_status',
    operation: 'createListingBulkCheckStatus',
    description:
      'Queue a status-refresh check against the originating marketplace for each selected listing. Useful for "is this still ' +
      'really live?" audits after extension issues. Returns a bulkJobId. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...BULK_LISTING_IDS_PROP,
        ...BULK_FILTERS_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-check-status', body, idempotencyKey);
    },
  },
  {
    name: 'preview_bulk_delist',
    operation: 'createListingBulkDelistPreview',
    description:
      'Preview which marketplaces a bulk delist would touch — returns per-marketplace activeCount + accountStatus so an agent ' +
      'can show the seller the blast radius before committing. Read-only. Pass an idempotencyKey for cache-replay safety.',
    inputSchema: {
      type: 'object',
      properties: {
        ...BULK_LISTING_IDS_PROP,
        ...BULK_FILTERS_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-delist-preview', body, idempotencyKey);
    },
  },
  {
    name: 'list_by_ids',
    operation: 'createListingById',
    description:
      'Hydrated fetch — returns listing rows merged with their parent inventory item defaults + every platformListings row. ' +
      'Useful for "open this selection in an editor" workflows. Up to 200 ids per call. Pass an idempotencyKey for cache-replay.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 200,
          description:
            'Master Crossly listing UUIDs to hydrate — the `id` from list_listings / list_listing_ids, '
            + 'NOT platformListingIds (those come back on each platformListings row in the response). '
            + '1 to 200 per call; 201 or more is a 400. Ids belonging to another user are dropped '
            + 'silently rather than erroring, so compare the returned count against what you sent.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/by-ids', body, idempotencyKey);
    },
  },
];
