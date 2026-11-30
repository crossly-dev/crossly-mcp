/**
 * Batch photo cleanup: remove the background, white or colour background, auto-crop, square, soft shadow, over
 * listings or a bulk-list batch. Backed by POST /v1/listings/photos/cleanup, GET /v1/listings/photos/cleanup/:jobId
 * and POST /v1/listings/photos/variants/:variantId/revert.
 */
import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

export const listingsPhotos: ToolDef[] = [
  {
    name: 'cleanup_listing_photos',
    description:
      'Clean up the photos of several listings (or of a bulk-list batch) in one job: cut the item out, put it on white ' +
      'or a colour, trim the empty border, pad to a square, add a soft shadow. Every edited photo becomes a NEW photo ' +
      'in the same place; the photo it replaced is kept and revert_listing_photo puts it back. Counts against the ' +
      "plan's monthly photo edits (failed photos are free; 402 plan_limit_reached when none are left). Returns a jobId: " +
      'poll get_photo_cleanup. By default only Crossly is updated; pushToMarketplaces also updates live listings.',
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
          minItems: 1,
          maxItems: 500,
          description: 'Master Crossly listing ids (from list_listings). Send this OR bulkBatchId.',
        },
        bulkBatchId: {
          type: 'string',
          format: 'uuid',
          description: "A bulk-list batch: cleans its items that are not listings yet. Send this OR listingIds.",
        },
        batchItemIds: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
          description: 'With bulkBatchId: only these items. Omit for every unpublished item of the batch.',
        },
        ops: {
          type: 'array',
          minItems: 1,
          items: { type: 'string' },
          description:
            'Steps, any order (they always run cut-out → crop → shadow → background → square): "remove_bg" (transparent ' +
            'PNG on its own), "white_bg", "color_bg:#rrggbb" (e.g. "color_bg:#f3f4f6"), "auto_crop", "square_pad", ' +
            '"shadow". One background at most. Typical marketplace look: ["white_bg","auto_crop","square_pad"].',
        },
        photoScope: {
          type: 'string',
          enum: ['cover', 'all'],
          description: '"cover" = only the first photo of each; "all" (default) = every photo.',
        },
        pushToMarketplaces: {
          type: 'boolean',
          description: 'Also send the new photos to every marketplace the listing is live on. Default false.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['ops'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/photos/cleanup', body, idempotencyKey);
    },
  },
  {
    name: 'get_photo_cleanup',
    description:
      "A photo cleanup job's status and counts, and every photo it replaced so far: { position, sourceUrl (the photo it " +
      'replaced), url (the new one), id (pass to revert_listing_photo) }. Status queued → running → completed / partial / failed.',
    inputSchema: {
      type: 'object',
      properties: {
        jobId: { type: 'string', format: 'uuid', description: 'The jobId cleanup_listing_photos returned.' },
      },
      required: ['jobId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { jobId } = args as { jobId: string };
      return apiGet(`/v1/listings/photos/cleanup/${encodeURIComponent(jobId)}`);
    },
  },
  {
    name: 'revert_listing_photo',
    description:
      'Undo one cleaned photo: puts back the photo it replaced, in the same place, on Crossly only. 409 when the edited ' +
      'photo is no longer on the listing (the seller removed or replaced it since).',
    inputSchema: {
      type: 'object',
      properties: {
        variantId: { type: 'string', format: 'uuid', description: 'A variant `id` from get_photo_cleanup.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['variantId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { variantId, idempotencyKey } = args as { variantId: string; idempotencyKey?: string };
      return apiPost(`/v1/listings/photos/variants/${encodeURIComponent(variantId)}/revert`, {}, idempotencyKey);
    },
  },
];
