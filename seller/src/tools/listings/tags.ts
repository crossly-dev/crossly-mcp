import { apiDelete, apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/**
 * Listing tags (`listings.tags`): storefront rails and shelves select listings by tag, so these are how an agent
 * curates a store. Compared case-insensitively; max 30 tags a listing, 40 characters a tag.
 */
export const listingsTags: ToolDef[] = [
  {
    name: 'list_listing_tags',
    operation: 'listListingTags',
    description:
      "The seller's listing tags with how many listings carry each, most used first. `q` filters by substring. " +
      'Use it before tagging so new tags reuse the existing spelling.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Substring filter (case-insensitive).' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 1000,
          default: 500,
          description: 'Most tags returned (1-1000, default 500); the most-used tags come first, so a cut drops the rare ones.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/listings/tags', args ?? {}),
  },
  {
    name: 'suggest_listing_tags',
    operation: 'listListingTagSuggest',
    description:
      'Deterministic tag suggestions for one listing (brand, category path, size, condition, colors, marketplace ' +
      "style tags, era words like 90s / y2k / vintage in the title), minus tags it has. `known` = the seller already " +
      'uses that tag on other listings.',
    inputSchema: {
      type: 'object',
      properties: { listingId: { type: 'string', description: 'Listing UUID.' } },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/listings/tags/suggest', { listingId: args.listingId }),
  },
  {
    name: 'bulk_tag_listings',
    operation: 'createListingTagBulk',
    description:
      'Add and/or remove tags on many listings at once (only the seller\'s own count). Removes apply first, then ' +
      'adds the missing ones up to 30 a listing. dryRun=true reports matched / changed / capped and the tags on the ' +
      'selection without writing. Tags never reach the marketplaces; they drive Crossly storefront rails.',
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs (1-5000).' },
        add: { type: 'array', items: { type: 'string' }, description: 'Tags to add.' },
        remove: { type: 'array', items: { type: 'string' }, description: 'Tags to remove (any case).' },
        dryRun: {
          type: 'boolean',
          default: false,
          description: 'true: write nothing, only report matched / changed / capped and the tags on the selection.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/tags/bulk', body, idempotencyKey);
    },
  },
  {
    name: 'rename_listing_tag',
    operation: 'createListingTagRename',
    description:
      'Rename a tag on every listing. When a listing already carries `to` (any case) the two merge into one. ' +
      'Storefront rails pointing at the old tag must be repointed by the seller.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'The existing tag (any case).' },
        to: { type: 'string', description: 'The new name; an existing tag here means merge.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { from, to, idempotencyKey } = args as { from: string; to: string; idempotencyKey?: string };
      return apiPost('/v1/listings/tags/rename', { from, to }, idempotencyKey);
    },
  },
  {
    name: 'delete_listing_tag',
    operation: 'deleteListingTag',
    description: 'Remove a tag (any case) from every listing of the seller. Confirm with the seller first.',
    inputSchema: {
      type: 'object',
      properties: { tag: { type: 'string', description: 'The tag to remove everywhere.' }, ...IDEMPOTENCY_PROP },
      required: ['tag'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(`/v1/listings/tags/${encodeURIComponent(args.tag as string)}`, args.idempotencyKey as string | undefined),
  },
];
