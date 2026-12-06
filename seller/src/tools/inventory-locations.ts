import { apiDelete, apiGet, apiPatch, apiPost, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Inventory locations (feature locations-entity): the store's storage as a tree of warehouses, zones, shelves and
 * bins. An item's location sets its storage bin to the location's code (what pick lists, stock counts and CSV read);
 * pick lists walk the tree in order.
 */

const KIND = {
  type: 'string',
  enum: ['warehouse', 'zone', 'shelf', 'bin'],
  description:
    'What the location is: `warehouse` (a building or room), `zone` (an aisle or area in it), `shelf` (a rack or ' +
    'shelf), `bin` (a tub, box or slot on a shelf). Any kind may sit under any other.',
} as const;

const LOCATION_ID = {
  type: 'string',
  description: 'UUID of the location (`id` from list_locations), not its code.',
} as const;

const LOCATION_PROPS = {
  code: {
    type: 'string',
    maxLength: 40,
    description: 'What is printed on the shelf, e.g. "A-3". Unique among the live locations at the same level.',
  },
  name: { type: 'string', maxLength: 120, description: 'A longer name when the code is terse, e.g. "Blue tubs by the door".' },
  kind: KIND,
  capacity: {
    type: 'integer',
    minimum: 1,
    description: 'Units the location holds at most, for the capacity fill. Omit (or null on update) for no limit.',
  },
  parentId: {
    type: 'string',
    description: 'UUID of the location it sits in (from list_locations). Omit for a top-level location.',
  },
  sortOrder: {
    type: 'integer',
    minimum: 0,
    description: 'Position among its siblings (0 first): the tree order and the pick path. Omit to append.',
  },
} as const;

type Args = Record<string, unknown> & { id?: string; idempotencyKey?: string };

export const inventoryLocationTools: ToolDef[] = [
  {
    name: 'list_locations',
    description:
      "List the store's inventory locations, flat: each has `parentId` (null = top level), `kind`, `code`, " +
      '`capacity` and what is there now (`itemCount`, `unitCount` of identified units, `used` units). Build the tree ' +
      'from `parentId`; siblings come in pick-path order. Use it to find a location id before move_items.',
    inputSchema: {
      type: 'object',
      properties: {
        archived: { type: 'boolean', description: 'Also return archived locations. Default false.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { archived, ...rest } = (args ?? {}) as Args;
      return storeGet('/v1/locations', { ...rest, ...(archived ? { archived: 'true' } : {}) });
    },
  },
  {
    name: 'get_location_contents',
    description:
      'What is stored in one location: its `path` of codes from the top, its child locations, the `items` there ' +
      '(with quantity), identified `units` placed there whose item lives elsewhere, and `fill` (used of capacity: ' +
      '`ok`, `near`, `full` or `over`; null without a capacity).',
    inputSchema: {
      type: 'object',
      properties: { id: LOCATION_ID },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/locations/${encodeURIComponent((args as Args).id as string)}/contents`),
  },
  {
    name: 'create_location',
    description:
      'Create an inventory location (a warehouse, zone, shelf or bin). A child is created in its parent\'s store; a ' +
      'top-level one in the given store. 409 `location_code_taken` when a location at the same level has the code. ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { ...LOCATION_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['code'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Args;
      return storeSend('POST', '/v1/locations', rest, idempotencyKey);
    },
  },
  {
    name: 'update_location',
    description:
      'Change a location: its code (written onto every item there at once), name, kind, capacity, parent (never ' +
      'inside itself or another store) or order. Send only what changes.',
    inputSchema: {
      type: 'object',
      properties: { id: LOCATION_ID, ...LOCATION_PROPS, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Args;
      return apiPatch(`/v1/locations/${encodeURIComponent(id as string)}`, body, idempotencyKey);
    },
  },
  {
    name: 'archive_location',
    description:
      'Archive a location: it leaves pickers, its history stays. Refused with 409 `location_not_empty` while items, ' +
      'units or child locations are in it: move_items them out first.',
    inputSchema: {
      type: 'object',
      properties: { id: LOCATION_ID, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as Args;
      return apiDelete(`/v1/locations/${encodeURIComponent(id as string)}`, idempotencyKey);
    },
  },
  {
    name: 'move_items',
    description:
      'Move inventory items to a location: each item\'s location and storage bin become the location\'s, and its ' +
      'identified units that sat with it move too. `unitIds` places single units (a copy kept in another bin). ' +
      '`locationId: null` clears the location. Ids that are not the seller\'s come back in `skipped`. At most 500 ' +
      'of each. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 500,
          description: 'UUIDs of inventory ITEMS (`inventory_items.id`), not listing ids.',
        },
        unitIds: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 500,
          description: 'UUIDs of identified units (from the item\'s units), to place one copy on its own.',
        },
        locationId: {
          type: ['string', 'null'],
          description: 'UUID of the location to move them to (from list_locations), or null to clear their location.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['locationId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Args;
      return apiPost('/v1/inventory/move', body, idempotencyKey);
    },
  },
];
