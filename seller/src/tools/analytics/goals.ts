/**
 * Seller goal tools (analytics-goals) over /v1/analytics/goals. goals_list needs `analytics:read`, goals_set
 * `analytics:write`. Store-scoped: the optional `storefrontId` travels as `X-Storefront-Id`. Spread into
 * `analyticsTools` (../analytics.ts), which registry.ts registers.
 *
 * goals_set picks its route from its arguments (no id = POST a new goal, an id = PATCH that goal), so it declares no
 * `operation`; goals_list declares none until the generate lane publishes the route's operation.
 */
import { STOREFRONT_ID_PROP, storeArgs, storeGet, storeSend } from '../../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from '../types.js';

const UNITS =
  'Units: profit and revenue in integer CENTS (250000 = $2,500.00), units_sold and listings_created as counts, ' +
  'sell_through as a fraction 0-1 (0.4 = 40%).';

export const ANALYTICS_GOAL_TOOL_DEFS: ToolDef[] = [
  {
    name: 'goals_list',
    description:
      "The store's active goals with this period's progress: each goal (metric, period week|month|quarter|year, " +
      'targetValue), the period window, actual to date, expectedLinear (straight line) and expectedWeighted (the ' +
      "seller's usual day-of-week pattern over the last 90 days) for where they should be by now, the projection to the " +
      'end of the period, progress = actual / target, and status ahead | on_pace | behind (within 5% of expected is on ' +
      `pace) | achieved | upcoming. scope all = every store's goals at once (each goal's storefrontId names its ` +
      `store; the account owner or an admin teammate only), for a seller with several stores. ${UNITS} analytics:read.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...STOREFRONT_ID_PROP,
        scope: {
          type: 'string',
          enum: ['store', 'all'],
          description: "store (default): the one store (storefrontId, else the default store). all: every store's goals.",
        },
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/analytics/goals/progress', args),
  },
  {
    name: 'goals_get',
    description:
      "The store's goals themselves, without progress: each goal's id, metric, period, targetValue, startsOn, tz and " +
      'whether it is active (paused goals included). Use goals_list for how they are tracking. scope all = every ' +
      `store's goals (the account owner or an admin teammate only). ${UNITS} analytics:read.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...STOREFRONT_ID_PROP,
        scope: {
          type: 'string',
          enum: ['store', 'all'],
          description: "store (default): the one store (storefrontId, else the default store). all: every store's goals.",
        },
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/analytics/goals', args),
  },
  {
    name: 'goals_set',
    description:
      'Set or change a goal. Without id: create one (metric, period and targetValue required; one ACTIVE goal per ' +
      'store, metric and period, a second is a 409 naming the existing goalId, so change that one instead). With id: ' +
      `change its targetValue or startsOn, or pause (active false) / resume (active true). ${UNITS} Confirm the target ` +
      'with the user first. analytics:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The goal to change (from goals_list rows[].goal.id). Omit to create a goal.' },
        metric: {
          type: 'string',
          enum: ['profit', 'revenue', 'units_sold', 'listings_created', 'sell_through'],
          description: 'Create only. profit = net profit; revenue = net sales; units_sold; listings_created = listings put up; sell_through.',
        },
        period: { type: 'string', enum: ['week', 'month', 'quarter', 'year'], description: 'Create only. Calendar periods.' },
        targetValue: { type: 'number', exclusiveMinimum: 0, description: `The target per period. ${UNITS}` },
        startsOn: { type: 'string', description: 'YYYY-MM-DD the goal counts from. Default today.' },
        tz: { type: 'string', description: 'Create only: IANA time zone the periods are cut in. Default UTC.' },
        active: { type: 'boolean', description: 'With id: false pauses the goal, true resumes it.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, id, ...rest } = args as { idempotencyKey?: string; id?: string } & Record<string, unknown>;
      if (typeof id === 'string' && id) {
        const { storefrontId, rest: fields } = storeArgs(rest);
        const patch: Record<string, unknown> = {};
        for (const k of ['targetValue', 'startsOn', 'active'] as const) if (fields[k] !== undefined) patch[k] = fields[k];
        return storeSend('PATCH', `/v1/analytics/goals/${encodeURIComponent(id)}`, { ...patch, storefrontId }, idempotencyKey);
      }
      return storeSend('POST', '/v1/analytics/goals', rest, idempotencyKey);
    },
  },
  {
    name: 'goals_delete',
    description:
      'Delete a goal (to stop tracking it for a while, pause it with goals_set active false instead). Confirm with the ' +
      'user first. analytics:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The goal id (from goals_list rows[].goal.id or goals_get).' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, id, ...rest } = args as { idempotencyKey?: string; id: string } & Record<string, unknown>;
      return storeSend('DELETE', `/v1/analytics/goals/${encodeURIComponent(id)}`, rest, idempotencyKey);
    },
  },
];
