import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/** Mirrors @crosslister/shared/store-settings STORE_SETTING_FAMILIES. */
const FAMILIES = [
  'listing-defaults',
  'shipping',
  'packing-slip',
  'restock',
  'channel-inventory',
  'price-rules',
  'field-rules',
  'policies',
  'vacation',
  'detected-events',
  'automation',
  'ai-config',
  'product-feeds',
  'smart-actions',
  'external-sales',
  'currency',
] as const;

const COPY_PROPS = {
  fromStorefrontId: { type: 'string', description: 'The store to copy FROM (a store id from list_stores).' },
  toStorefrontIds: {
    type: 'array',
    items: { type: 'string' },
    minItems: 1,
    maxItems: 50,
    description: 'The stores to copy TO (store ids of the same account). The source is skipped if listed.',
  },
  families: {
    type: 'array',
    items: { type: 'string', enum: [...FAMILIES] },
    description:
      'Which groups to copy; omit for all of them. policies = shipping/return/payment policies and which is the ' +
      'default; shipping = ship-from addresses and package presets; product-feeds = feed config only (every copy gets ' +
      'its own URL). price-rules, field-rules and detected-events are kept once per account, so every store already ' +
      'uses them: they come back shared:true with nothing to copy.',
  },
  mode: {
    type: 'string',
    enum: ['merge', 'replace'],
    description:
      '"merge" (default): add what a target store lacks and never change what it already chose. "replace": make every ' +
      'target match the source (matched rows are overwritten in place; rows the source lacks are removed unless a ' +
      'listing still uses them; a product feed is never deleted).',
  },
};

const RESULT =
  'Returns { mode, fromStorefrontId, stores: [{ storefrontId, storeName, families: [{ family, add, overwrite, skip, ' +
  'remove, shared }] }] }, counted in rows (a settings body is one row).';

const IMPORT_PROPS = {
  storefrontId: { type: 'string', description: 'The store to import INTO (a store id from list_stores).' },
  document: {
    type: 'object',
    description: 'The settings file exactly as export_store_settings returned it.',
    additionalProperties: true,
  },
  families: { ...COPY_PROPS.families, description: 'Which groups of the file to import; omit for every group it holds.' },
  mode: {
    type: 'string',
    enum: ['merge', 'replace'],
    description:
      '"merge" (default): add what the store lacks and never change what it already chose. "replace": make the store ' +
      'match the file (matched rows are overwritten in place; rows the file lacks are removed unless a listing still ' +
      'uses them; a product feed is never deleted).',
  },
};

const IMPORT_RESULT =
  'Returns { mode, dryRun, storefrontId, storeName, families: [{ family, add, overwrite, skip, remove, shared }] }, ' +
  'counted in rows (a settings body is one row).';

/** The body both import calls send: every group of the file unless some are named. */
function importBody(args: Record<string, unknown>) {
  const families = Array.isArray(args.families) && args.families.length ? args.families : 'all';
  return { storefrontId: args.storefrontId, document: args.document, families, mode: args.mode ?? 'merge' };
}

export const storeSettingsCopyTools: ToolDef[] = [
  {
    name: 'preview_store_settings_copy',
    description:
      'Preview copying settings from one of your stores to others, without changing anything: per target store and ' +
      'group, how many rows would be added, overwritten, skipped and removed. Run it before copy_store_settings and ' +
      'show the seller the counts. ' +
      RESULT,
    inputSchema: {
      type: 'object',
      properties: { ...COPY_PROPS },
      required: ['fromStorefrontId', 'toStorefrontIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const families = Array.isArray(args.families) && args.families.length ? (args.families as string[]).join(',') : 'all';
      return apiGet('/v1/store-settings/copy/preview', {
        fromStorefrontId: args.fromStorefrontId,
        toStorefrontIds: (args.toStorefrontIds as string[]).join(','),
        families,
        mode: args.mode ?? 'merge',
      });
    },
  },
  {
    name: 'copy_store_settings',
    description:
      'Copy settings (policies, shipping, listing defaults, packing slip, vacation, AI settings, product feeds, …) from ' +
      'one of your stores to others. Each target store gets an Activity entry naming the store copied from. Billing ' +
      'and plans are never copied. Preview first with preview_store_settings_copy. ' +
      RESULT,
    inputSchema: {
      type: 'object',
      properties: { ...COPY_PROPS, ...IDEMPOTENCY_PROP },
      required: ['fromStorefrontId', 'toStorefrontIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, families, ...rest } = args as Record<string, unknown> & { idempotencyKey?: string };
      const body = { ...rest, families: Array.isArray(families) && families.length ? families : 'all' };
      return apiPost('/v1/store-settings/copy', body, idempotencyKey);
    },
  },
  {
    name: 'export_store_settings',
    description:
      "Export one of your stores' settings as a JSON file (a backup, a template for a new store, or a setup to share): " +
      '{ format: "crossly.store-settings", version, exportedAt, store: { name }, families: { <group>: { body } | ' +
      '{ rows } } }. Never holds secrets (AI keys, feed URL tokens) or ids. Pass the whole result to ' +
      'preview_store_settings_import / import_store_settings as `document`.',
    inputSchema: {
      type: 'object',
      properties: {
        storefrontId: { type: 'string', description: 'The store to export (a store id from list_stores).' },
        families: { ...COPY_PROPS.families, description: 'Which groups to export; omit for all of them.' },
      },
      required: ['storefrontId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const families = Array.isArray(args.families) && args.families.length ? (args.families as string[]).join(',') : 'all';
      return apiGet('/v1/store-settings/export', { storefrontId: args.storefrontId, families });
    },
  },
  {
    name: 'preview_store_settings_import',
    description:
      'Preview importing a settings file (from export_store_settings) into one of your stores, without changing ' +
      'anything: per group, how many rows would be added, overwritten, skipped and removed. Run it before ' +
      'import_store_settings and show the seller the counts. ' +
      IMPORT_RESULT,
    inputSchema: {
      type: 'object',
      properties: { ...IMPORT_PROPS },
      required: ['storefrontId', 'document'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/store-settings/import/preview', importBody(args)),
  },
  {
    name: 'import_store_settings',
    description:
      'Import a settings file (from export_store_settings) into one of your stores. The store gets an Activity entry. ' +
      'Rows match by name, never by id, so a file from another store or account works. Preview first with ' +
      'preview_store_settings_import. ' +
      IMPORT_RESULT,
    inputSchema: {
      type: 'object',
      properties: { ...IMPORT_PROPS, ...IDEMPOTENCY_PROP },
      required: ['storefrontId', 'document'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey } = args as { idempotencyKey?: string };
      return apiPost('/v1/store-settings/import', importBody(args), idempotencyKey);
    },
  },
];
