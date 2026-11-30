import { apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/**
 * Duplicate listing / list similar (`listings.duplicate`): POST /v1/listings/{id}/duplicate and
 * /v1/listings/bulk-duplicate. The copies are drafts titled like the original; nothing is published.
 *
 * No `operation` yet: the generated operation table (src/generated/, from the published OpenAPI) gains these routes
 * on the next `generate` lane run, and the tools declare them then.
 */
const COPY_PROPS = {
  keepPhotos: { type: 'boolean', default: true, description: 'Copy the photos and video (default true).' },
  keepPlatformOverrides: {
    type: 'boolean',
    default: true,
    description: 'Copy the per-marketplace overrides: titles, prices, categories set for one marketplace (default true).',
  },
  resetSku: {
    type: 'boolean',
    default: true,
    description: "Leave the copy's SKU empty (default true; two listings rarely share a SKU). false keeps the original's.",
  },
  inventory: {
    type: 'string',
    enum: ['none', 'same', 'new'],
    default: 'none',
    description:
      "'none' (default): the copy has no inventory item. 'same': it sells the original's stock (one item, two " +
      "listings). 'new': a new inventory item per copy (counts against the plan's monthly items).",
  },
} as const;

export const listingsDuplicate: ToolDef[] = [
  {
    name: 'duplicate_listing',
    description:
      "Copy one of the seller's listings into 1-50 new DRAFT listings (\"copy item\", \"list similar\"): same " +
      'title (no "[COPY]" suffix; the draft\'s duplicatedFromId points back), description, price, specifics, ' +
      'package size, photos and per-marketplace overrides. Marketplace state, stats and sale state are never ' +
      'copied, so it works on sold and archived listings too. Returns { sourceListingId, listingIds, copies }. ' +
      'Edit each draft (update_listing) and crosspost it when ready; nothing is published here. 404 for an unknown ' +
      "listing, 402 when the plan's monthly item limit is reached.",
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'The listing to copy (UUID).' },
        count: { type: 'integer', minimum: 1, maximum: 50, default: 1, description: 'How many drafts (1-50).' },
        ...COPY_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listingId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        listingId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/listings/${encodeURIComponent(listingId)}/duplicate`, body, idempotencyKey);
    },
  },
  {
    name: 'bulk_duplicate_listings',
    description:
      'One draft copy of each of 1-100 listings, made the same way as duplicate_listing. A listing that cannot be ' +
      'copied is reported on its own row ({ sourceListingId, listingIds: [], error: { code, message } }) and the ' +
      'rest go on; after a plan-limit refusal the remaining rows are reported refused. Returns ' +
      '{ duplicated, failed, results }.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 100, description: 'Listing UUIDs.' },
        ...COPY_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/bulk-duplicate', body, idempotencyKey);
    },
  },
];
