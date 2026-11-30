import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const SOURCE_PLATFORMS = ['shopify', 'woocommerce', 'bigcommerce', 'wix', 'squarespace', 'lightspeed_r', 'lightspeed_x'];
const FIELDS = ['title', 'description', 'price', 'images', 'quantity', 'sku', 'brand', 'tags'];

const platformProp = {
  type: 'string',
  enum: SOURCE_PLATFORMS,
  description:
    "The seller's own store acting as the sync SOURCE. shopify / woocommerce / bigcommerce / lightspeed_x push " +
    'webhooks (changes land in seconds); wix / squarespace / lightspeed_r are synced by polling. lightspeed_r and ' +
    'lightspeed_x are in-store POS (Lightspeed Retail R-Series / X-Series): stock is per shop/outlet and can never be ' +
    'a store-owned field — in-store sales and stock received at the register reach Crossly on their own.',
};

const posPlatformProp = {
  type: 'string',
  enum: ['lightspeed_r', 'lightspeed_x'],
  description: 'lightspeed_r = Lightspeed Retail R-Series, lightspeed_x = Lightspeed Retail X-Series (ex-Vend).',
};

export const sourceSyncTools: ToolDef[] = [
  {
    name: 'list_source_sync',
    operation: 'listSourceSync',
    description:
      "List every store that can be a continuous-sync source (Shopify, WooCommerce, BigCommerce, Wix, Squarespace) with " +
      'whether it is connected, its sync settings (on/off, which fields the store owns, deletion handling, auto-export ' +
      'channels) and status (webhooks registered, last event, last reconcile, last error, linked product count).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/source-sync'),
  },
  {
    name: 'list_source_sync_events',
    operation: 'listSourceSyncEvents',
    description:
      'Recent source-sync activity, newest first: each webhook delivery and each change a reconcile applied, with its ' +
      'outcome (created / updated / unchanged / deleted / skipped / failed), the fields written and the Crossly listing.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { ...platformProp, description: 'Only this source store. Omit for every store.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many events to return (1-200, default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/source-sync/events', { platform: args.platform, limit: args.limit }),
  },
  {
    name: 'update_source_sync',
    operation: 'updateSourceSync',
    description:
      "Update one store's continuous-sync settings. Turning `enabled` on (store must be connected) registers the " +
      "store's product webhooks and starts a first full reconcile. Fields the store owns follow it on every change; " +
      'every other field is Crossly-owned and never written by a sync, and a sync never writes a blank value. ' +
      'Returns the store status. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: platformProp,
        enabled: { type: 'boolean', description: 'Turn continuous sync from this store on (true) or off (false).' },
        sourceOwnedFields: {
          type: 'array',
          items: { type: 'string', enum: FIELDS },
          description:
            'Fields the STORE owns (it wins on change). Default: title, description, price, images, quantity. Leave a field ' +
            'out to keep Crossly edits to it, e.g. omit price to set channel prices in Crossly.',
        },
        importNewProducts: { type: 'boolean', description: 'Create Crossly listings for products newly added to the store (default true).' },
        onSourceDelete: {
          type: 'string',
          enum: ['delist_everywhere', 'source_only'],
          description:
            'When a product is deleted or unpublished on the store: delist_everywhere = end it on every channel (default); ' +
            "source_only = mark only the store's copy removed and leave other channels live.",
        },
        autoExportEnabled: { type: 'boolean', description: 'Automatically crosslist products newly imported from this store.' },
        autoExportPlatforms: {
          type: 'array',
          items: { type: 'string' },
          description: "Channels auto-export publishes to, e.g. ['ebay','poshmark']. Each must be connected; the store itself is ignored.",
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platform, idempotencyKey, ...body } = args as Record<string, unknown>;
      return apiPatch(`/v1/source-sync/${encodeURIComponent(String(platform))}`, body, idempotencyKey as string | undefined);
    },
  },
  {
    name: 'sync_source_now',
    operation: 'createSourceSyncSync',
    description:
      'Reconcile a source store now: re-read its whole catalogue and apply every new product, edit, stock change and ' +
      'removal (runs in the background; returns 202). Sync must be enabled for the store.',
    inputSchema: {
      type: 'object',
      properties: { platform: platformProp, ...IDEMPOTENCY_PROP },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/source-sync/${encodeURIComponent(String(args.platform))}/sync`, {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'list_pos_locations',
    operation: 'getSourceSyncLocation',
    description:
      'In-store POS only (Lightspeed R-Series = lightspeed_r, X-Series = lightspeed_x): list the shops (R) / outlets (X) on ' +
      'the connected account and which one Crossly syncs with. Stock and in-store sales are read from, and online sales ' +
      'are written to, that ONE location.',
    inputSchema: {
      type: 'object',
      properties: { platform: posPlatformProp },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/source-sync/${encodeURIComponent(String(args.platform))}/locations`),
  },
  {
    name: 'set_pos_location',
    operation: 'updateSourceSyncLocation',
    description:
      'In-store POS only: choose the Lightspeed shop/outlet whose stock and sales Crossly syncs. The id must be one ' +
      'list_pos_locations returns. Changing it re-bases stock tracking on the new location (no stock is moved).',
    inputSchema: {
      type: 'object',
      properties: {
        platform: posPlatformProp,
        locationId: { type: 'string', description: 'The shop/outlet id from list_pos_locations.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform', 'locationId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut(
        `/v1/source-sync/${encodeURIComponent(String(args.platform))}/location`,
        { locationId: args.locationId },
        args.idempotencyKey as string | undefined,
      ),
  },
];
