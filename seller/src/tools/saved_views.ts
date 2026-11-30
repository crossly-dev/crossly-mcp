import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/** shared/saved-views.ts SAVED_VIEW_RESOURCES (keep in step: the tool schema is static JSON). */
const RESOURCES = [
  'listings',
  'inventory',
  'sales',
  'orders',
  'returns',
  'customers',
  'inbox',
  'offers',
  'automation_runs',
  'publishing',
  'issues',
] as const;

const RESOURCE_WORDS =
  "'listings' = the crossposted-listings list; 'inventory' = the inventory-item list; 'sales' = the sales list; " +
  "'orders' = the buyer-order list; 'returns' = the returns list; 'customers' = the customer list; 'inbox' = the " +
  "message inbox; 'offers' = the offers inbox; 'automation_runs' = the automation runs list; 'publishing' = the " +
  "publishing queue; 'issues' = the listing issues page.";

const VISIBILITY_PROP = {
  type: 'string',
  enum: ['private', 'store'],
  description:
    "'private' = only you see the view; 'store' = every teammate working in the same store sees it (the store is " +
    "the X-Storefront-Id the token works in, else the default store). Only the view's creator, the account owner or " +
    'a team admin can change it.',
} as const;

const PINNED_PROP = {
  type: 'boolean',
  description:
    "true = show the view as a tab on its list page, after the page's own status tabs. At most 3 pinned views per " +
    'page in a store; pinning a fourth is refused (400) until one is unpinned.',
} as const;

export const savedViewsTools: ToolDef[] = [
  {
    name: 'list_saved_views',
    operation: 'listSavedViews',
    description:
      "List the saved views you see in the store (per-page filter+sort+viewMode combos): your private views and the " +
      "store's shared ones. Each row carries visibility, pinned, canEdit and isDefault (YOUR default for that page). " +
      'Optional `resource` narrows to one list page. Ordered by sortOrder then name. A listings view id can be used ' +
      "as an automation scope (a repricing assignment's saved_view scope, a workflow find.listings node's viewId).",
    inputSchema: {
      type: 'object',
      properties: {
        resource: {
          type: 'string',
          enum: [...RESOURCES],
          description:
            'Optional: return only the views saved for one list page. Omit for every resource. ' +
            RESOURCE_WORDS +
            ' Matched exactly against the stored string, so an unknown value returns an empty list ' +
            'rather than an error.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/saved-views', { resource: args.resource }),
  },
  {
    name: 'create_saved_view',
    operation: 'createSavedView',
    description:
      'Create a saved view in the store. resource picks which page it belongs to. filters is the filter blob the page ' +
      'already understands. viewMode is the per-resource display mode (grid/table/etc.); layout (listings only) the grid ' +
      'columns and density. visibility private (default) or store (shared with the team); pinned shows it as a tab (max 3 ' +
      'per page). isDefault=true makes it YOUR default for that page, clearing your other one. Pass an idempotencyKey on ' +
      'retries.',
    inputSchema: {
      type: 'object',
      properties: {
        resource: {
          type: 'string',
          enum: [...RESOURCES],
          description:
            'Which list page this view belongs to — required, and it decides which page can ever ' +
            'recall it. ' +
            RESOURCE_WORDS +
            ' Also the scope of the one-default-per-page rule below.',
        },
        name: {
          type: 'string',
          maxLength: 100,
          description:
            'Label the seller sees on the saved-view chip, e.g. "Unsold Poshmark over 30 days". ' +
            'Required, 1-100 characters. Not unique — two views may share a name.',
        },
        filters: {
          type: 'object',
          description:
            'The stored filter set itself: an arbitrary JSON object the list page wrote and will ' +
            'replay verbatim. The server stores it as jsonb without validating any key, so it must ' +
            'match what the target resource page understands. The seller dashboard writes, per ' +
            'resource: `search` (string), the status tab (`statusTab` for listings, `statusFilter` ' +
            'for inventory, `activeTab` for orders), `platformFilter`/`labelFilter` (string arrays), ' +
            '`sort` (string), `pageSize` (number), `viewMode`, and an `advanced` object of the ' +
            'per-page advanced filters. Defaults to {} (a view that filters nothing).',
        },
        viewMode: {
          type: ['string', 'null'],
          description:
            'Display mode to restore with the filters. Max 40 characters; the web app only ever ' +
            "writes 'row' (dense table rows) or 'grid' (photo tiles). Pass null, or omit, to leave " +
            "the page's current display mode alone when the view is applied.",
        },
        layout: {
          type: ['object', 'null'],
          description:
            "The listings grid layout to restore with the view (resource 'listings' only; other pages ignore it): " +
            '`columns` (ordered right-hand cells: sku, price, quantity, days_listed, engagement, quality, tags, labels, ' +
            'updated_at, or `<platform>:price` for a pinned marketplace price, e.g. "ebay:price"), `photo` (boolean), ' +
            "`density` ('comfortable' | 'compact') and optional `mobileMeta` (up to two of sku, quantity, days_listed, " +
            'engagement, quality, tags, labels, updated_at: the seller app tile second line). Send the whole layout. ' +
            "Null, or omit, to leave the seller's current layout alone when the view is applied.",
          properties: {
            columns: { type: 'array', items: { type: 'string' }, maxItems: 40, description: 'Ordered right-hand cells, each once.' },
            photo: { type: 'boolean', description: 'Show the listing photo as the leading cell.' },
            density: { type: 'string', enum: ['comfortable', 'compact'], description: 'Row height.' },
            mobileMeta: { type: 'array', items: { type: 'string' }, maxItems: 2, description: 'The app tile second line, up to two fields.' },
          },
          required: ['columns', 'photo', 'density'],
          additionalProperties: false,
        },
        isDefault: {
          type: 'boolean',
          default: false,
          description:
            'true = make this the view that loads automatically when YOU open that page (defaults ' +
            'are per teammate). Your other default for the same page in this store is cleared first, ' +
            'so you have at most one per page. Default false.',
        },
        visibility: VISIBILITY_PROP,
        pinned: PINNED_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['resource', 'name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/saved-views', body, idempotencyKey);
    },
  },
  {
    name: 'update_saved_view',
    operation: 'updateSavedView',
    description:
      'Update a saved view (PATCH). Any subset of name / filters / viewMode / layout / visibility / pinned / sortOrder / ' +
      'isDefault may be supplied. isDefault alone ("set as my default") works on any view you see; the other fields need ' +
      "the view's creator, the account owner or a team admin (else 403). Pass an idempotencyKey on retries.",
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            'UUID of the saved view to update, from list_saved_views. Must be a view the caller ' +
            "sees in the store — anything else 404s. The view's `resource` cannot be changed; create a new view " +
            'to move a filter set to another page.',
        },
        name: {
          type: 'string',
          maxLength: 100,
          description:
            'Rename the view (1-100 characters). Omit to leave the current label unchanged.',
        },
        filters: {
          type: 'object',
          description:
            'Replaces the stored filter object wholesale — it is NOT merged, so send the complete ' +
            'filter set, not just the keys that changed. Same free-form jsonb blob the resource page ' +
            'understands (search / status tab / platform + label arrays / sort / pageSize / advanced ' +
            'object). Omit to keep the existing filters.',
        },
        viewMode: {
          type: ['string', 'null'],
          description:
            "Display mode to restore, max 40 characters; the web app writes 'row' (dense table rows) " +
            "or 'grid' (photo tiles). Pass null to clear it so applying the view leaves the page's " +
            'display mode alone. Omit to keep the existing value.',
        },
        layout: {
          type: ['object', 'null'],
          description:
            "The listings grid layout to restore with the view (resource 'listings' only; other pages ignore it): " +
            '`columns` (ordered right-hand cells: sku, price, quantity, days_listed, engagement, quality, tags, labels, ' +
            'updated_at, or `<platform>:price` for a pinned marketplace price, e.g. "ebay:price"), `photo` (boolean), ' +
            "`density` ('comfortable' | 'compact') and optional `mobileMeta` (up to two of sku, quantity, days_listed, " +
            'engagement, quality, tags, labels, updated_at: the seller app tile second line). Send the whole layout. ' +
            "Null, or omit, to leave the seller's current layout alone when the view is applied.",
          properties: {
            columns: { type: 'array', items: { type: 'string' }, maxItems: 40, description: 'Ordered right-hand cells, each once.' },
            photo: { type: 'boolean', description: 'Show the listing photo as the leading cell.' },
            density: { type: 'string', enum: ['comfortable', 'compact'], description: 'Row height.' },
            mobileMeta: { type: 'array', items: { type: 'string' }, maxItems: 2, description: 'The app tile second line, up to two fields.' },
          },
          required: ['columns', 'photo', 'density'],
          additionalProperties: false,
        },
        isDefault: {
          type: 'boolean',
          description:
            'true = make this YOUR auto-loading view for its page, clearing your other default for ' +
            'that page in this store (defaults are per teammate). false = stop it being your default, ' +
            'leaving that page with none for you. Omit to leave as-is.',
        },
        visibility: VISIBILITY_PROP,
        pinned: PINNED_PROP,
        sortOrder: {
          type: 'integer',
          description:
            'Manual ordering position among that resource\'s views — list_saved_views sorts ascending ' +
            'by sortOrder, then by name. Lower sorts first; new views start at 0, and negatives are ' +
            'allowed to pin one ahead of them. Omit to leave the current position.',
        },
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
      return apiPatch(`/v1/saved-views/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_saved_view',
    operation: 'deleteSavedView',
    description: 'Delete a saved view preset by id. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            'UUID of the saved view to delete, from list_saved_views. Scoped to the calling seller, ' +
            'so another user\'s id deletes nothing. Deleting only discards the stored filter preset — ' +
            'no listings, orders or other records are touched. If it was the resource\'s default, that ' +
            'resource is simply left with no default.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(
        `/v1/saved-views/${encodeURIComponent(args.id as string)}`,
        args.idempotencyKey as string | undefined,
      ),
  },
];
