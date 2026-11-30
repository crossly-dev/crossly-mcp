import { apiGet, apiPatch, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Your store's showroom in Crossly World, as one document: read it, arrange it
 * with ops (place, move, remove, fill, sort, clear, fixtures, room, settings),
 * fill a fixture from a filter, or replace the whole layout. The same service
 * validates the web organizer and the 3D editor, with the same error codes.
 */
const STORE = { type: 'string', format: 'uuid', description: 'Which store (default: your default store).' } as const;
const VERSION = {
  type: 'string',
  description: 'The version you read; refuses with version_conflict if the showroom changed since.',
} as const;
const SORT = {
  type: 'object',
  properties: {
    by: { type: 'string', enum: ['price', 'age', 'value', 'title'] },
    dir: { type: 'string', enum: ['asc', 'desc'] },
  },
  required: ['by'],
  additionalProperties: false,
} as const;
const FILTER = {
  type: 'object',
  description: 'Which items: any combination narrows the match.',
  properties: {
    category: { type: 'string', description: 'Market category slug, e.g. sneakers.' },
    display: { type: 'string', description: 'Items whose display is this profile slug.' },
    tag: { type: 'string', description: 'An inventory tag or label.' },
    brand: { type: 'string' },
    search: { type: 'string', description: 'Title contains (case-insensitive).' },
    collectionId: { type: 'string', format: 'uuid', description: 'A store collection (lookbook).' },
    itemIds: { type: 'array', items: { type: 'string', format: 'uuid' }, maxItems: 1000 },
    unplacedOnly: { type: 'boolean', description: 'Skip items pinned on other fixtures (default true).' },
    listedOnly: { type: 'boolean', description: 'Only items with a live Crossly listing.' },
  },
  additionalProperties: false,
} as const;

export const showroomTools: ToolDef[] = [
  {
    name: 'get_showroom',
    operation: 'getShowroom',
    description:
      "Your store's Crossly World showroom: room and look, fixtures with their slot grids (units x slotsPerUnit), where every item stands (pinned or automatic), sharing settings, the stock that can stand there, and the version for safe writes.",
    inputSchema: { type: 'object', properties: { storefrontId: STORE }, additionalProperties: false },
    handler: (args) => {
      const { storefrontId } = args as { storefrontId?: string };
      return apiGet(`/v1/showroom`, { storefrontId });
    },
  },
  {
    name: 'get_showroom_catalog',
    operation: 'getShowroomCatalog',
    description:
      'Every fixture display (with its kind: wall, shelf, rack, table, case, bin, and slots per unit) and every room size, theme, surface, shopfront, facade, sign style, sign font and window mood a showroom can use.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/showroom/catalog`, {}),
  },
  {
    name: 'arrange_showroom',
    operation: 'updateShowroom2',
    description:
      "Apply showroom ops in order, all or nothing. Ops: {op:'place'|'move', itemId, fixtureId, unit, slot, replace?}, {op:'remove', itemId}, {op:'fill', fixtureId, filter, sort?, mode?}, {op:'sort', fixtureId, by, dir?}, {op:'clear', fixtureId?}, {op:'add_fixture', fixture:{id, display, label?, units?, position?, rotation?, hidden?}}, {op:'update_fixture', fixtureId, patch}, {op:'remove_fixture', fixtureId}, {op:'set_room', room:{name?, size?, ceiling?, look?}}, {op:'set_settings', settings:{visibility?, openToAll?, groupBy?, sortBy?, overlay?}}. Refusals: slot_occupied, item_not_in_store, fixture_capacity, unknown_fixture, unknown_display, version_conflict (details.opIndex names the op).",
    inputSchema: {
      type: 'object',
      properties: {
        ops: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] },
          description: 'The ops, in order.',
        },
        expectedVersion: VERSION,
        storefrontId: STORE,
      },
      required: ['ops'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { storefrontId, ...body } = args as { storefrontId?: string } & Record<string, unknown>;
      return apiPatch(`/v1/showroom`, body, undefined, { storefrontId });
    },
  },
  {
    name: 'fill_showroom_fixture',
    operation: 'updateShowroom2',
    description:
      'Fill one showroom fixture with the items a filter matches (category, tag, brand, collection, search, item ids), in price / age / value / title order. Grows the fixture by units when it needs room; mode replace empties it first.',
    inputSchema: {
      type: 'object',
      properties: {
        fixtureId: { type: 'string', pattern: '^[a-z0-9-]{1,16}$', description: 'The fixture (from get_showroom).' },
        filter: FILTER,
        sort: {
          ...SORT,
          description:
            'Order to stand the matched items in: by price (listing price), age (days in stock), value (cost held) or title; dir asc or desc (default asc).',
        },
        mode: {
          type: 'string',
          enum: ['append', 'replace'],
          description: 'append (default): add after what the fixture already shows. replace: empty the fixture first.',
        },
        expectedVersion: VERSION,
        storefrontId: STORE,
      },
      required: ['fixtureId', 'filter'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { storefrontId, expectedVersion, ...op } = args as {
        storefrontId?: string;
        expectedVersion?: string;
      } & Record<string, unknown>;
      return apiPatch(`/v1/showroom`, { ops: [{ op: 'fill', ...op }], expectedVersion }, undefined, { storefrontId });
    },
  },
  {
    name: 'replace_showroom_layout',
    operation: 'updateShowroom',
    description:
      'Replace the whole showroom layout: {room, fixtures, placements, settings} exactly as get_showroom returns them (fixtures and placements as stored: auto fixtures and unpinned placements may be left out). Validated as a whole.',
    inputSchema: {
      type: 'object',
      properties: {
        room: { type: 'object', description: 'The room exactly as get_showroom returns it: name, size, ceiling and look.' },
        fixtures: {
          type: 'array',
          items: { type: 'object' },
          description: 'The fixtures as get_showroom returns them: id, display, label, units, position, rotation, hidden.',
        },
        placements: {
          type: 'array',
          items: { type: 'object' },
          description: 'Where each item stands: itemId, fixtureId, unit, slot, pinned. Unpinned placements may be left out.',
        },
        settings: {
          type: 'object',
          description: 'Sharing and view settings as get_showroom returns them: visibility, openToAll, groupBy, sortBy, overlay.',
        },
        expectedVersion: VERSION,
        storefrontId: STORE,
      },
      required: ['room', 'fixtures', 'placements', 'settings'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { storefrontId, ...body } = args as { storefrontId?: string } & Record<string, unknown>;
      return apiPut(`/v1/showroom`, body, undefined, { storefrontId });
    },
  },
];
