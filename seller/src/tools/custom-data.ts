import { apiGet, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Custom channels (marketplaces the seller keeps by hand: Amazon, a consignment shop) and custom listing fields,
 * per store, over /v1/custom-channels, /v1/custom-fields and /v1/listings/:id/custom-*.
 */

const ID = (what: string) => ({ id: { type: 'string', description: `The ${what} id.` } }) as const;

const CHANNEL_PROPS = {
  name: { type: 'string', maxLength: 60, description: 'The channel name, unique in the store (e.g. "Amazon").' },
  iconColor: { type: ['string', 'null'], description: 'Chip colour as #rrggbb; null for the neutral chip.' },
  urlTemplate: {
    type: ['string', 'null'],
    maxLength: 500,
    description: "A link template with {sku} / {listing_id}, pre-filling each listing's page there. null clears it.",
  },
} as const;

const FIELD_TYPES = ['text', 'number', 'select', 'date'];

type Args = Record<string, unknown> & { id?: string; listingId?: string; channelId?: string; idempotencyKey?: string };

export const customDataTools: ToolDef[] = [
  {
    name: 'list_custom_channels',
    description:
      "List the store's custom channels: marketplaces Crossly has no integration for, whose listing status the " +
      'seller sets by hand. Each has a `custom:<id>` platform key and how many listings are on it.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/custom-channels', args),
  },
  {
    name: 'get_custom_channel',
    description: 'One custom channel of the store: name, chip colour and link template.',
    inputSchema: {
      type: 'object',
      properties: { ...ID('custom channel'), ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as Args;
      return storeGet(`/v1/custom-channels/${encodeURIComponent(String(id))}`, rest);
    },
  },
  {
    name: 'create_custom_channel',
    description: 'Add a custom channel to the store (name, optional chip colour and URL template).',
    inputSchema: {
      type: 'object',
      properties: { ...CHANNEL_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Args;
      return storeSend('POST', '/v1/custom-channels', rest, idempotencyKey);
    },
  },
  {
    name: 'update_custom_channel',
    description: 'Rename a custom channel or change its colour or URL template.',
    inputSchema: {
      type: 'object',
      properties: { ...ID('custom channel'), ...CHANNEL_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as Args;
      return storeSend('PATCH', `/v1/custom-channels/${encodeURIComponent(String(id))}`, rest, idempotencyKey);
    },
  },
  {
    name: 'delete_custom_channel',
    description: "Remove a custom channel. Listings' live and ended rows on it go; sold rows stay as sale history.",
    inputSchema: {
      type: 'object',
      properties: { ...ID('custom channel'), ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as Args;
      return storeSend('DELETE', `/v1/custom-channels/${encodeURIComponent(String(id))}`, rest, idempotencyKey);
    },
  },
  {
    name: 'set_listing_custom_channel',
    description:
      'Mark a listing listed, sold or ended on one of its store\'s custom channels, with its link and price there. ' +
      'The first "sold" records a manual sale of one unit, which ends the item on every other marketplace.' +
      ' Calls PUT /api/v1/listings/{id}/custom-channels/{channelId}; reference: https://crossly.net/docs/ref-customdata.',
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'The listing id.' },
        channelId: { type: 'string', description: 'The custom channel id (from list_custom_channels).' },
        status: {
          type: 'string',
          enum: ['listed', 'sold', 'ended'],
          description: 'listed = live there; sold = sold there (the first records one unit sold); ended = taken down there.',
        },
        url: { type: ['string', 'null'], description: "The listing's page there; omit to keep (or fill from the template)." },
        price: { type: ['number', 'null'], description: 'Price there in dollars; omit to keep, null for the listing price.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingId', 'channelId', 'status'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listingId, channelId, idempotencyKey, ...body } = args as Args;
      return apiPut(
        `/v1/listings/${encodeURIComponent(String(listingId))}/custom-channels/${encodeURIComponent(String(channelId))}`,
        body,
        idempotencyKey,
      );
    },
  },
  {
    name: 'list_custom_fields',
    description:
      "List the store's custom listing fields in form order: key (the cf=<key>:<value> listings filter and the " +
      'custom_<key> CSV column), label, type, the choices of a select and whether the listings grid shows it.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/custom-fields', args),
  },
  {
    name: 'get_custom_field',
    description: 'One custom listing field of the store: its name, type and (for select) options.',
    inputSchema: {
      type: 'object',
      properties: { ...ID('custom field'), ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as Args;
      return storeGet(`/v1/custom-fields/${encodeURIComponent(String(id))}`, rest);
    },
  },
  {
    name: 'create_custom_field',
    description: 'Add a custom listing field to the store. The key and type are fixed once made.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', maxLength: 40, description: 'Lowercase letters, digits, underscores; starts with a letter (lot_number).' },
        label: { type: 'string', maxLength: 60, description: 'The name the listing form and grid show.' },
        type: {
          type: 'string',
          enum: FIELD_TYPES,
          description: 'text (free text), number, select (one of `options`) or date (YYYY-MM-DD). Fixed once made.',
        },
        options: { type: 'array', items: { type: 'string' }, description: "A select's choices (required for a select)." },
        showInGrid: { type: 'boolean', description: 'Show it as a column in the listings grid.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['key', 'label', 'type'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Args;
      return storeSend('POST', '/v1/custom-fields', rest, idempotencyKey);
    },
  },
  {
    name: 'update_custom_field',
    description: "Change a custom field's label, choices (a removed choice is cleared from listings), grid column or order.",
    inputSchema: {
      type: 'object',
      properties: {
        ...ID('custom field'),
        label: { type: 'string', maxLength: 60, description: 'The name the listing form and grid show.' },
        options: { type: 'array', items: { type: 'string' }, description: "A select's full list of choices; a removed choice is cleared from listings." },
        showInGrid: { type: 'boolean', description: 'Show it as a column in the listings grid.' },
        position: { type: 'integer', minimum: 0, description: 'Its place in the form, 0 first.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as Args;
      return storeSend('PATCH', `/v1/custom-fields/${encodeURIComponent(String(id))}`, rest, idempotencyKey);
    },
  },
  {
    name: 'delete_custom_field',
    description: "Remove a custom field and every listing's value of it.",
    inputSchema: {
      type: 'object',
      properties: { ...ID('custom field'), ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as Args;
      return storeSend('DELETE', `/v1/custom-fields/${encodeURIComponent(String(id))}`, rest, idempotencyKey);
    },
  },
  {
    name: 'get_listing_custom_data',
    description: "A listing's status on each of its store's custom channels and its custom field values by key.",
    inputSchema: {
      type: 'object',
      properties: { listingId: { type: 'string', description: 'The listing id.' } },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/listings/${encodeURIComponent(String((args as Args).listingId))}/custom-data`),
  },
  {
    name: 'set_listing_custom_fields',
    description: "Set a listing's custom field values by key; null or an empty string clears one. Keys not sent are kept.",
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'The listing id.' },
        values: {
          type: 'object',
          description: 'Field key → value (string or number; a date is YYYY-MM-DD; a select one of its choices).',
          additionalProperties: { type: ['string', 'number', 'null'] },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingId', 'values'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listingId, idempotencyKey, values } = args as Args & { values?: unknown };
      return apiPut(`/v1/listings/${encodeURIComponent(String(listingId))}/custom-fields`, { values }, idempotencyKey);
    },
  },
];
