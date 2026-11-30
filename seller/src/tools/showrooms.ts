import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * A store's showrooms, plural (GET/POST /v1/showrooms, /v1/showrooms/:id/...). The singular get_showroom /
 * arrange_showroom tools stay and act on the store's PRIMARY showroom. An extra showroom has a monthly fee and is
 * added in the dashboard: create_showroom adds only a free one (a token never moves money).
 */
const ID = { type: 'string', format: 'uuid', description: 'The showroom (from list_showrooms).' } as const;
const VERSION = {
  type: 'string',
  description: 'The version you read; refuses with version_conflict if the showroom changed since.',
} as const;

const enc = (s: unknown) => encodeURIComponent(String(s));

export const showroomsTools: ToolDef[] = [
  {
    name: 'list_showrooms',
    operation: 'listShowrooms',
    description:
      "Your store's showrooms in Crossly World, primary first: name, visibility, auto-include inventory, pinned items, fixtures, billing (included / active / past due) and the plots each stands on.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet(`/v1/showrooms`, args),
  },
  {
    name: 'create_showroom',
    operation: 'createShowroom',
    description:
      "Add a showroom to your store. The first is included; an extra one has a monthly fee and must be added in Hub › Worlds › Showrooms (this answers 402 world_payment_failed). autoIncludeInventory: stand all live stock on its fixtures automatically (default off: only what you place).",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 120, description: 'The showroom name visitors see, 1 to 120 characters.' },
        autoIncludeInventory: {
          type: 'boolean',
          description: 'true = stand all live stock on its fixtures automatically; false (default) = only the items you place.',
        },
        theme: { type: 'string', maxLength: 40, description: "The room's look theme key (up to 40 characters); omit for the default look." },
        ...STOREFRONT_ID_PROP,
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', `/v1/showrooms`, args),
  },
  {
    name: 'get_showroom_by_id',
    operation: 'getShowroomById',
    description:
      'One showroom: room and look, fixtures (with holders), where every item stands, settings (visibility, hours, auto-include) and stock, plus the version for safe writes.',
    inputSchema: { type: 'object', properties: { showroomId: ID, ...STOREFRONT_ID_PROP }, required: ['showroomId'], additionalProperties: false },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeGet(`/v1/showrooms/${enc(showroomId)}`, rest);
    },
  },
  {
    name: 'arrange_showroom_by_id',
    operation: 'updateShowroom3',
    description:
      "Apply ops to one showroom in order, all or nothing: the same ops as arrange_showroom (place, move, remove, fill, sort, clear, add_fixture, update_fixture, remove_fixture, set_room, set_settings). A fixture may name a holder; premium holders must be owned (holder_not_owned).",
    inputSchema: {
      type: 'object',
      properties: {
        showroomId: ID,
        ops: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] },
          description:
            'The ops, applied in order, all or nothing (1 to 200). Each is an object with `op` (place, move, remove, fill, sort, clear, add_fixture, update_fixture, remove_fixture, set_room, set_settings) and that op\'s fields, as in arrange_showroom.',
        },
        expectedVersion: VERSION,
        ...STOREFRONT_ID_PROP,
      },
      required: ['showroomId', 'ops'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeSend('PATCH', `/v1/showrooms/${enc(showroomId)}`, rest);
    },
  },
  {
    name: 'replace_showroom_by_id',
    operation: 'updateShowroomById',
    description:
      "Replace one showroom's whole layout: {room, fixtures, placements, settings} exactly as get_showroom_by_id returns them (auto fixtures and unpinned placements may be left out). Validated as a whole; expectedVersion refuses with version_conflict on a concurrent edit.",
    inputSchema: {
      type: 'object',
      properties: {
        showroomId: ID,
        room: { type: 'object', description: 'The room exactly as get_showroom_by_id returns it: name, size, ceiling and look.' },
        fixtures: {
          type: 'array',
          items: { type: 'object' },
          description: 'The fixtures as get_showroom_by_id returns them: id, display, label, units, position, rotation, hidden, holder.',
        },
        placements: {
          type: 'array',
          items: { type: 'object' },
          description: 'Where each item stands: itemId, fixtureId, unit, slot, pinned. Unpinned placements may be left out.',
        },
        settings: {
          type: 'object',
          description: 'Sharing and view settings as get_showroom_by_id returns them: visibility, openToAll, hours, auto-include, groupBy, sortBy, overlay.',
        },
        expectedVersion: VERSION,
        ...STOREFRONT_ID_PROP,
      },
      required: ['showroomId', 'room', 'fixtures', 'placements', 'settings'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeSend('PUT', `/v1/showrooms/${enc(showroomId)}`, rest);
    },
  },
  {
    name: 'archive_showroom',
    operation: 'deleteShowroom',
    description:
      'Archive a showroom: made private, taken off its plots, billing stopped. Nothing is deleted. The primary cannot be archived (showroom_primary).',
    inputSchema: { type: 'object', properties: { showroomId: ID, ...STOREFRONT_ID_PROP }, required: ['showroomId'], additionalProperties: false },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeSend('DELETE', `/v1/showrooms/${enc(showroomId)}`, rest);
    },
  },
  {
    name: 'search_showroom_items',
    operation: 'listShowroomItemSearch',
    description:
      "Search your store's in-stock items by title, brand or SKU, to place on a showroom fixture or in a window slot. Each hit carries badges: listed, passport, multi_unit.",
    inputSchema: {
      type: 'object',
      properties: {
        showroomId: ID,
        q: { type: 'string', maxLength: 80, description: 'Words to match in the item title, brand or SKU; empty returns your stock unfiltered.' },
        brand: { type: 'string', maxLength: 80, description: 'Only items of this brand.' },
        category: { type: 'string', maxLength: 80, description: 'Item type or department.' },
        condition: { type: 'string', maxLength: 40, description: 'Only items in this condition (e.g. new, used).' },
        listed: {
          type: 'string',
          enum: ['listed', 'unlisted', 'any'],
          description: "'listed' = only items with a live listing; 'unlisted' = only items not listed anywhere; 'any' (default) = both.",
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['showroomId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeGet(`/v1/showrooms/${enc(showroomId)}/item-search`, rest);
    },
  },
  {
    name: 'get_showroom_billing',
    operation: 'getShowroomBilling',
    description: "A showroom's billing (included, active and paid through, past due, cancelled) and the rails a payment can use.",
    inputSchema: { type: 'object', properties: { showroomId: ID, ...STOREFRONT_ID_PROP }, required: ['showroomId'], additionalProperties: false },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeGet(`/v1/showrooms/${enc(showroomId)}/billing`, rest);
    },
  },
  {
    name: 'get_showroom_placement',
    operation: 'getShowroomPlacement',
    description: 'The plots a showroom stands on, and the plots your store owns or rents that it could stand on.',
    inputSchema: { type: 'object', properties: { showroomId: ID, ...STOREFRONT_ID_PROP }, required: ['showroomId'], additionalProperties: false },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeGet(`/v1/showrooms/${enc(showroomId)}/placement`, rest);
    },
  },
  {
    name: 'assign_showroom_plot',
    operation: 'createShowroomPlacement',
    description: 'Stand a showroom on a plot your store owns or rents (403 if it does not; 409 if another showroom stands there).',
    inputSchema: {
      type: 'object',
      properties: { showroomId: ID, plotId: { type: 'string', format: 'uuid', description: 'The plot your store owns or rents (from get_showroom_placement).' }, ...STOREFRONT_ID_PROP },
      required: ['showroomId', 'plotId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { showroomId, ...rest } = args as { showroomId: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/showrooms/${enc(showroomId)}/placement`, rest);
    },
  },
  {
    name: 'unassign_showroom_plot',
    operation: 'deleteShowroomPlacement',
    description: 'Take a showroom off a plot (the plot stays yours).',
    inputSchema: {
      type: 'object',
      properties: { showroomId: ID, plotId: { type: 'string', format: 'uuid', description: 'The plot to take the showroom off (one it stands on).' }, ...STOREFRONT_ID_PROP },
      required: ['showroomId', 'plotId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { showroomId, plotId, ...rest } = args as { showroomId: string; plotId: string } & Record<string, unknown>;
      return storeSend('DELETE', `/v1/showrooms/${enc(showroomId)}/placement/${enc(plotId)}`, rest);
    },
  },
  {
    name: 'list_place_stands',
    description:
      "The stands a drop can stand at in one of your World places (a drop's world.boothSpotIndex is a stand's index): name, display, units and capacity, whether another of your drops already stands there (takenBy) and priceCents (null: your own place costs nothing extra). Place: kind shop (your shop's primary showroom), plot (the showroom standing on that plot; none = no stands) or showroom.",
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['shop', 'plot', 'showroom'], description: 'Which kind of place: shop (default), plot or showroom.' },
        id: { type: 'string', format: 'uuid', description: 'The plot or showroom id (not for shop).' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const { kind, id, ...rest } = args as { kind?: string; id?: string } & Record<string, unknown>;
      if (!kind || kind === 'shop') return storeGet(`/v1/world/stands/shop`, rest);
      if (!id) throw new Error(`A ${kind} place needs its id.`);
      return storeGet(`/v1/world/stands/${enc(kind)}/${enc(id)}`, rest);
    },
  },
];
