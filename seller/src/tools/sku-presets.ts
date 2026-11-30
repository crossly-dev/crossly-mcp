import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/** SKU presets, per store (spec LD): what the listing form's SKU button offers. */

const TOKENS =
  'Tokens: {item_name} {brand} {category} {condition} {color} {size} {price} {source} {list_date} (or {date}) {year} ' +
  '{month} {seq} (zero-padded running count) {rand} (4 random characters) {location.code} (the item bin code). ' +
  'Values are uppercased and stripped to A-Z0-9; ' +
  'an empty or unknown value is dropped with no dangling separator. Separators and literal text are kept as written.';

const PRESET_ID = { id: { type: 'string', description: 'The SKU preset id (from list_sku_presets).' } } as const;

const PRESET_PROPS = {
  name: { type: 'string', maxLength: 60, description: 'The preset name, unique in the store (e.g. "Shoes").' },
  template: { type: 'string', maxLength: 200, description: `The SKU template, e.g. "{brand}_{item_name}_{list_date}". ${TOKENS}` },
  isDefault: {
    type: 'boolean',
    description: "Make it the store's default: auto-fills the SKU of every new listing created without one.",
  },
} as const;

const FIELDS_PROP = {
  fields: {
    type: 'object',
    description: 'The listing fields to generate from (item_name, brand, category, condition, color, size, price, source). Omit for a sample listing.',
    properties: {
      item_name: { type: 'string', description: 'Listing title.' },
      brand: { type: 'string', description: 'Brand.' },
      category: { type: 'string', description: 'Top-level category.' },
      condition: { type: 'string', description: 'Condition, e.g. "good".' },
      color: { type: 'string', description: 'Primary color.' },
      size: { type: 'string', description: 'Size.' },
      price: { type: 'number', description: 'Price (whole dollars in the SKU).' },
      source: { type: 'string', description: 'Where the item came from.' },
      location_code: { type: 'string', description: 'The item location code, for {location.code}, e.g. "A-3".' },
    },
    additionalProperties: false,
  },
} as const;

type Args = Record<string, unknown> & { id?: string; idempotencyKey?: string };

export const skuPresetTools: ToolDef[] = [
  {
    name: 'list_sku_presets',
    operation: 'listSkuPresets',
    description:
      "List the store's SKU presets (named SKU templates), which one is the store default, and what new listings " +
      'auto-fill their SKU from right now (meta.autoFill: the default preset, the legacy account template, or none).',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/sku-presets', args),
  },
  {
    name: 'get_sku_preset',
    operation: 'getSkuPreset',
    description: "One SKU preset of the store: its name, template and whether it is the store's default.",
    inputSchema: {
      type: 'object',
      properties: { ...PRESET_ID, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as Args;
      return storeGet(`/v1/sku-presets/${encodeURIComponent(String(id))}`, rest);
    },
  },
  {
    name: 'create_sku_preset',
    operation: 'createSkuPreset',
    description: `Create a named SKU preset in the store; isDefault=true also makes it the default that auto-fills new listings. ${TOKENS}`,
    inputSchema: {
      type: 'object',
      properties: { ...PRESET_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['name', 'template'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Args;
      return storeSend('POST', '/v1/sku-presets', rest, idempotencyKey);
    },
  },
  {
    name: 'update_sku_preset',
    operation: 'updateSkuPreset',
    description: "Rename a SKU preset, change its template, or make it (or stop it being) the store's default.",
    inputSchema: {
      type: 'object',
      properties: { ...PRESET_ID, ...PRESET_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as Args;
      return storeSend('PATCH', `/v1/sku-presets/${encodeURIComponent(String(id))}`, rest, idempotencyKey);
    },
  },
  {
    name: 'delete_sku_preset',
    operation: 'deleteSkuPreset',
    description: 'Delete a SKU preset of the store. Deleting the default leaves new listings with manual SKUs.',
    inputSchema: {
      type: 'object',
      properties: { ...PRESET_ID, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as Args;
      return storeSend('DELETE', `/v1/sku-presets/${encodeURIComponent(String(id))}`, rest, idempotencyKey);
    },
  },
  {
    name: 'set_default_sku_preset',
    operation: 'updateSkuPresetDefault',
    description:
      "Choose the store's default SKU preset, which auto-fills the SKU of new listings created without one. " +
      'presetId null clears the default (manual SKUs).',
    inputSchema: {
      type: 'object',
      properties: {
        presetId: { type: ['string', 'null'], description: 'The preset id to make the default, or null for none.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['presetId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Args;
      return storeSend('PUT', '/v1/sku-presets/default', rest, idempotencyKey);
    },
  },
  {
    name: 'generate_sku',
    operation: 'createSkuPresetPreview',
    description:
      'Generate a SKU from a saved preset (presetId) or an unsaved template, for the given listing fields or a sample ' +
      `listing. Nothing is saved: put the result in the listing's sku. ${TOKENS}`,
    inputSchema: {
      type: 'object',
      properties: {
        presetId: { type: 'string', description: 'A saved preset of the store (from list_sku_presets).' },
        template: { type: 'string', maxLength: 200, description: 'An unsaved template, when no presetId is given.' },
        ...FIELDS_PROP,
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/sku-presets/preview', args),
  },
];
