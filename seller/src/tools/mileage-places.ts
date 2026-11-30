/**
 * Mileage saved places and sourcing-trip suggestions (/v1/mileage/places, /v1/mileage/from-sourcing). Spread into
 * taxTools (tools/tax.ts) beside log_mileage, which takes the place ids these return. No `operation` yet: the
 * generated operation table gains these routes with the next OpenAPI emit.
 */
import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const PLACE_PROPS = {
  name: { type: 'string', description: 'What the seller calls the place ("Home", "Goodwill on Burnet"), 1-120 characters.' },
  address: { type: 'string', description: 'Optional street address, max 300 characters. A record only: nothing geocodes it.' },
  lat: { type: 'number', minimum: -90, maximum: 90, description: 'Optional latitude.' },
  lng: { type: 'number', minimum: -180, maximum: 180, description: 'Optional longitude.' },
  isHome: {
    type: 'boolean',
    description: 'Make this the one home place (clears any other): the start of every suggested sourcing trip.',
  },
} as const;

const split = (args: Record<string, unknown>) => {
  const { idempotencyKey, ...body } = args;
  return { body, key: idempotencyKey as string | undefined };
};

export const mileagePlaceTools: ToolDef[] = [
  {
    name: 'list_mileage_places',
    description:
      "The seller's saved mileage places (home first, then by name): ids to pass as fromPlaceId / toPlaceId on " +
      'log_mileage. Each has name, address, optional lat/lng and isHome.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/mileage/places'),
  },
  {
    name: 'get_mileage_place',
    description: 'One saved mileage place: its name, address and whether it is home, as list_mileage_places shows it.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Saved-place UUID from list_mileage_places.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/mileage/places/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'get_mileage_route',
    description:
      'The one-way miles of the newest trip logged between two saved places (either direction). legMiles is null ' +
      'when the pair was never driven: there is no maps provider, so ask the seller for the miles then.',
    inputSchema: {
      type: 'object',
      properties: {
        fromPlaceId: { type: 'string', description: 'Saved-place UUID from list_mileage_places.' },
        toPlaceId: { type: 'string', description: 'Saved-place UUID from list_mileage_places.' },
      },
      required: ['fromPlaceId', 'toPlaceId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/mileage/places/route', { fromPlaceId: args.fromPlaceId, toPlaceId: args.toPlaceId }),
  },
  {
    name: 'create_mileage_place',
    description: 'Save a mileage place (home, a storage unit, a thrift store) so trips can pick it as From / To.',
    inputSchema: {
      type: 'object',
      properties: { ...PLACE_PROPS, ...IDEMPOTENCY_PROP },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { body, key } = split(args);
      return apiPost('/v1/mileage/places', body, key);
    },
  },
  {
    name: 'update_mileage_place',
    description: 'Change a saved mileage place. Only the fields you pass change; logged trips keep their text.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Saved-place UUID from list_mileage_places.' },
        ...PLACE_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args;
      const { body, key } = split(rest);
      return apiPatch(`/v1/mileage/places/${encodeURIComponent(id as string)}`, body, key);
    },
  },
  {
    name: 'delete_mileage_place',
    description:
      'Delete a saved mileage place. Trips that used it keep their start / end text and their miles; only the link ' +
      'to the place goes. Confirm with the seller first.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Saved-place UUID from list_mileage_places.' }, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(`/v1/mileage/places/${encodeURIComponent(args.id as string)}`, args.idempotencyKey as string | undefined),
  },
  {
    name: 'suggest_mileage_from_sourcing',
    description:
      'Suggested round trips for sourcing-log receipts that name a vendor: each has a ready log_mileage draft (from ' +
      'the home place to the saved place the vendor names, miles from the last trip between them or null) and ' +
      'tripId when a trip is already logged for that receipt. Writes nothing: show the drafts, then log_mileage the ' +
      'ones the seller confirms (miles filled in), passing sourcingLogRef.',
    inputSchema: {
      type: 'object',
      properties: {
        sourcingLogRefs: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 50,
          description: 'Receipt refs to suggest for (from list_sourcing_receipts loggedAt as "log:<loggedAt>"); omit for the newest 50.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/mileage/from-sourcing', args.sourcingLogRefs ? { sourcingLogRefs: args.sourcingLogRefs } : {}),
  },
];
