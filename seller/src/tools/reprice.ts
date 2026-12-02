import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The reprice log and approvals. Tools whose actions use DIFFERENT HTTP
 * methods dispatch through functions declared above the array, so the
 * v1-parity scanner cannot cross them.
 */

const enc = encodeURIComponent;

function listReprices(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { pending?: boolean; listingId?: string; limit?: number };
  return apiGet('/v1/reprice-events', { pending: a.pending === undefined ? undefined : String(a.pending), listingId: a.listingId, limit: a.limit });
}

const ASSIGNMENT_FIELDS = ['name', 'scope', 'strategy', 'params', 'floorCents', 'breakEvenFloor', 'approvalMode', 'checkEveryHours', 'enabled'] as const;

function assignmentBody(args: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const k of ASSIGNMENT_FIELDS) if (args[k] !== undefined) body[k] = args[k];
  return body;
}

function repriceAssign(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: 'strategies' | 'list' | 'create' | 'update' | 'delete'; id?: string; idempotencyKey?: string };
  if (a.action === 'strategies') return apiGet('/v1/repricing/strategies');
  if (a.action === 'list') return apiGet('/v1/repricing/assignments');
  if (a.action === 'create') return apiPost('/v1/repricing/assignments', assignmentBody(args), a.idempotencyKey);
  if (!a.id) return Promise.reject(new Error('id is required to update or delete an assignment'));
  if (a.action === 'update') return apiPatch(`/v1/repricing/assignments/${enc(a.id)}`, assignmentBody(args), a.idempotencyKey);
  return apiDelete(`/v1/repricing/assignments/${enc(a.id)}`, a.idempotencyKey);
}

function soldComps(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { marketSkuId?: string; condition?: string; listingId?: string };
  return apiGet('/v1/pricing/sold-comps', { marketSkuId: a.marketSkuId, condition: a.condition, listingId: a.listingId });
}

export const repriceTools: ToolDef[] = [
  {
    name: 'reprice_events',
    title: 'List reprice decisions',
    operation: 'listRepriceEvents',
    description:
      'The reprice log, read-only: every decision a listing.reprice rule or repricing assignment made, newest first ' +
      '(applied, held at a floor, or pending approval when the rule asks first). pending=true for only those waiting; ' +
      'listingId for one listing. Decide a pending one with approve_reprice_event or skip_reprice_event.',
    inputSchema: {
      type: 'object',
      properties: {
        pending: { type: 'boolean', description: 'true = only proposals waiting for approval.' },
        listingId: { type: 'string', description: 'Only events for this listing id (uuid).' },
        limit: { type: 'number', description: 'Most events to return, 1-200.' },
      },
      additionalProperties: false,
    },
    handler: (args) => listReprices(args),
  },
  {
    name: 'approve_reprice_event',
    operation: 'createRepriceEventApprove',
    description:
      'Approve one pending reprice proposal (an event from reprice_events with pending=true): applies exactly the ' +
      'recorded price to the recorded marketplace listing, so the live price changes. Proposals older than three ' +
      'days expire instead. automation:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The reprice event id (from reprice_events).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as { id: string; idempotencyKey?: string };
      return apiPost(`/v1/reprice-events/${enc(id)}/approve`, {}, idempotencyKey);
    },
  },
  {
    name: 'skip_reprice_event',
    operation: 'createRepriceEventSkip',
    description:
      'Skip one pending reprice proposal (an event from reprice_events with pending=true): the proposal is closed ' +
      'and the price stays as it is. automation:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The reprice event id (from reprice_events).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as { id: string; idempotencyKey?: string };
      return apiPost(`/v1/reprice-events/${enc(id)}/skip`, {}, idempotencyKey);
    },
  },
  {
    name: 'reprice_assign',
    description:
      'Repricing assignments: reprice a set of listings, a saved listings view or a category with one strategy, on a schedule. '
      + 'strategies: the strategies and the settings each takes. list: every assignment with its last price move, next check '
      + 'and how many changes wait for approval. create: scope + strategy (+ params, floorCents, breakEvenFloor, approvalMode, '
      + 'checkEveryHours). update: any of those, or enabled=false to pause. delete: stop it (its decisions stay in reprice_events). '
      + 'The floor is never breached. approvalMode "ask" records each change as pending (decide it with approve_reprice_event / skip_reprice_event). '
      + 'automation:write to create, update or delete.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['strategies', 'list', 'create', 'update', 'delete'], description: 'strategies = the picker; list = assignments; create / update / delete one (update and delete need id).' },
        id: { type: 'string', description: 'update / delete: the assignment id (from list).' },
        name: { type: 'string', description: 'create / update: a name; default "<strategy>: <scope>".' },
        scope: {
          type: 'object',
          description: 'create / update: {"kind":"listings","listingIds":[uuid,...]} (max 1000), {"kind":"category","category":"Jackets"} or {"kind":"saved_view","savedViewId":uuid} (a saved listings view; its filters are copied).',
        },
        strategy: { type: 'string', enum: ['undercut_lowest', 'match_market', 'scheduled_decay', 'raise_back', 'sold_median'], description: 'create / update: the strategy (see action=strategies).' },
        params: { type: 'object', description: 'create / update: the strategy settings, e.g. {"undercutByCents":100} or {"percentOfMedian":95}; plus ceilingCents, minChangeCents, minSampleSize.' },
        floorCents: { type: 'number', description: 'create / update: never below this price, in cents (a listing or item floor still wins). null clears it.' },
        breakEvenFloor: { type: 'boolean', description: 'create / update: also never below break-even on the item cost.' },
        approvalMode: { type: 'string', enum: ['auto', 'ask'], description: 'create / update: auto applies changes; ask records them for approval.' },
        checkEveryHours: { type: 'number', enum: [6, 12, 24, 48, 168], description: 'create / update: how often to check. Default 24.' },
        enabled: { type: 'boolean', description: 'create / update: false = paused. Default true.' },
        idempotencyKey: { type: 'string', description: 'create / update / delete: sent as the Idempotency-Key header.' },
      },
      required: ['action'],
    },
    handler: (args) => repriceAssign(args),
  },
  {
    name: 'sold_comps',
    operation: 'getPricingSoldComp',
    description:
      'What one catalog product actually sold for across Crossly in the last 180 days — the numbers a listing.reprice rule '
      + 'with strategy "sold_median" prices against. Pass marketSkuId (+ optional condition) OR one of your listingIds. '
      + 'Returns median / p25 / p75 / p10 / p90 in integer cents (p10 and p90 null under 10 sales), the sale count, the last '
      + 'sale, and daysToSell (median / p25 / p75 days from listing to sale). comps is null until there are 3+ sales from 2+ '
      + 'sellers; holdCode then says why (no_market_sku, mixed_inventory, below_privacy_floor). Needs listings:read.',
    inputSchema: {
      type: 'object',
      properties: {
        marketSkuId: { type: 'string', description: 'The catalog SKU (uuid). Give this or listingId, not both.' },
        condition: { type: 'string', description: 'With marketSkuId: only sales in this condition. Omit for items with no condition set.' },
        listingId: { type: 'string', description: 'One of your listings (uuid); the SKU and condition of its inventory are used.' },
      },
    },
    handler: (args) => soldComps(args),
  },
];
