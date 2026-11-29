import { apiGet, apiPatch } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

type Key = string | undefined;

/**
 * Each record kind's assignee routes, one literal path per call (no lookup table): the v1 / SDK / MCP parity test
 * reads the path text, so a path built from a table is invisible to it.
 */
const ASSIGN_ONE: Readonly<Record<string, (id: string, body: unknown, key: Key) => Promise<unknown>>> = {
  listing: (id, body, key) => apiPatch(`/v1/listings/${id}/assignee`, body, key),
  inventory_item: (id, body, key) => apiPatch(`/v1/inventory/${id}/assignee`, body, key),
  order: (id, body, key) => apiPatch(`/v1/orders/${id}/assignee`, body, key),
  return: (id, body, key) => apiPatch(`/v1/returns/${id}/assignee`, body, key),
};
const ASSIGN_MANY: Readonly<Record<string, (body: unknown, key: Key) => Promise<unknown>>> = {
  listing: (body, key) => apiPatch('/v1/listings/assignee', body, key),
  inventory_item: (body, key) => apiPatch('/v1/inventory/assignee', body, key),
  order: (body, key) => apiPatch('/v1/orders/assignee', body, key),
  return: (body, key) => apiPatch('/v1/returns/assignee', body, key),
};

const ENTITY_PROP = {
  entity: {
    type: 'string',
    enum: Object.keys(ASSIGN_ONE),
    description: "What to assign: 'listing' (drafts are listings too), 'inventory_item', 'order' or 'return'.",
  },
};

function routeOf<T>(table: Readonly<Record<string, T>>, entity: unknown): T {
  const fn = table[String(entity)];
  if (!fn) throw new Error(`entity must be one of ${Object.keys(table).join(', ')}`);
  return fn;
}

/**
 * Work assignment: who on the seller's team works a listing, draft, inventory item, order or return. The list tools
 * filter by it (`assignee`: 'me', 'none', 'any' or a team member id).
 */
export const workAssignmentTools: ToolDef[] = [
  {
    name: 'list_assignees',
    description:
      "The seller's teammates that work can be assigned to (active team seats). Each has a memberId (what an " +
      'assignment stores), name, email, role, and isMe for the token holder. Call this before assign_record to pick ' +
      'the memberId; the account owner holds no seat, so "unassigned" is the owner\'s own queue.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/assignees'),
  },
  {
    name: 'assign_record',
    description:
      'Assign ONE listing, draft, inventory item, order or return to a teammate, or unassign it (assigneeMemberId ' +
      'null). Returns { id, assigneeMemberId, changed }; changed is false when it already had that assignee. A ' +
      'memberId that is not an active seat on the team is refused (400 invalid_assignee). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ENTITY_PROP,
        id: { type: 'string', description: 'The record UUID.' },
        assigneeMemberId: {
          type: ['string', 'null'],
          description: 'The teammate (memberId from list_assignees), or null to unassign.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['entity', 'id', 'assigneeMemberId'],
      additionalProperties: false,
    },
    handler: async (args) =>
      routeOf(ASSIGN_ONE, args.entity)(
        encodeURIComponent(String(args.id)),
        { assigneeMemberId: args.assigneeMemberId ?? null },
        args.idempotencyKey as Key,
      ),
  },
  {
    name: 'bulk_assign_records',
    description:
      'Assign up to 500 records of one kind at once: all to one teammate (assigneeMemberId), dealt round robin ' +
      'across several (roundRobin: memberIds, starting with whoever has the fewest), or unassigned (assigneeMemberId ' +
      'null). Returns { entity, updated, notFound, assignments }. Ids that are not the seller\'s are listed in ' +
      'notFound and left alone. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ENTITY_PROP,
        ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 500, description: 'Record UUIDs.' },
        assigneeMemberId: {
          type: ['string', 'null'],
          description: 'One teammate for all of them, or null to unassign. Omit when roundRobin is set.',
        },
        roundRobin: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 50,
          description: 'Deal the records across these teammates (memberIds) in turn.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['entity', 'ids'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { entity, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return routeOf(ASSIGN_MANY, entity)(body, idempotencyKey);
    },
  },
];
