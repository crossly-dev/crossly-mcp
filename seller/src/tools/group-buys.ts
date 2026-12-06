/**
 * Running a group buy over /v1 (docs/TRADE-PLATFORM.md §D3). list_group_buys / start_group_buy are in
 * ./seller-xmarket.ts; start_group_buy accepts the full body too.
 *
 *   get_group_buy               GET   /v1/group-buys/{id}                    listings:read
 *   update_group_buy            PATCH /v1/group-buys/{id}                    listings:write
 *   extend_group_buy            POST  /v1/group-buys/{id}/extend             listings:write
 *   close_group_buy             POST  /v1/group-buys/{id}/close              listings:write
 *   cancel_group_buy            POST  /v1/group-buys/{id}/cancel             listings:write
 *   message_group_buy           POST  /v1/group-buys/{id}/message            listings:write
 *   export_group_buy_participants GET /v1/group-buys/{id}/participants.csv   orders:read
 *   start_group_buy_full        POST  /v1/group-buys (tiers by quantity)     listings:write
 */
import { apiGet, apiPatch, apiPost } from '../api.js';
import type { ToolDef } from './types.js';

const enc = encodeURIComponent;
const ID = { id: { type: 'string', description: 'The group buy id.' } };
const KEY = { idempotencyKey: { type: 'string', description: 'Sent as the Idempotency-Key header; stable per intent.' } };

const CONFIG = {
  title: { type: 'string', description: 'Headline shown to buyers (defaults to the listing title).' },
  description: { type: 'string', description: 'What buyers get, up to 2000 characters.' },
  tiers: {
    type: 'array',
    description: '1-8 tiers by TOTAL committed quantity: [{ minQty, priceCents }], priceCents integer CENTS per unit, falling as minQty rises, all below the listing price.',
    items: { type: 'object', properties: { minQty: { type: 'number' }, priceCents: { type: 'number' } }, required: ['minQty', 'priceCents'] },
  },
  goalQty: { type: 'number', description: 'Headline goal in units (default: the top tier).' },
  minQtyToProceed: { type: 'number', description: 'Fewer committed units than this at the deadline runs the goal-miss policy.' },
  perBuyerMax: { type: 'number', description: 'Most units one buyer may commit.' },
  paymentMode: { type: 'string', enum: ['authorize', 'pay_refund'], description: 'authorize = hold now, capture at close (max 6 days); pay_refund = charge now, refund the difference at close (max 30 days).' },
  goalMiss: { type: 'string', enum: ['cancel', 'proceed', 'extend_once'], description: 'What happens below the minimum at the deadline.' },
  extendDays: { type: 'number', description: 'Days added once by extend_once (1-14).' },
  visibility: { type: 'string', enum: ['public', 'followers', 'loyalty_tier', 'link'], description: 'Who can see and join.' },
  visibilityTierId: { type: 'string', description: 'loyalty_tier: the minimum loyalty tier id.' },
  placement: { type: 'object', description: '{ storefront, site, marketplace, pinned } booleans.', additionalProperties: true },
  shareCopy: { type: 'string', description: 'Share text, up to 280 characters.' },
  shareImageUrl: { type: 'string', description: 'Share image URL.' },
};

export const groupBuyTools: ToolDef[] = [
  {
    name: 'start_group_buy_full',
    operation: 'createGroupBuy',
    description: 'Start a group buy with every control: tiers by committed quantity, goal, minimum to proceed, per-buyer max, deadline (endsAt ISO or days), payment mode, goal-miss policy, visibility, placement, share copy. listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        listingSlug: { type: 'string', description: 'Your listing (must have at least 2 in stock).' },
        endsAt: { type: 'string', description: 'ISO deadline (or use days).' },
        days: { type: 'number', description: 'Days from now (default 5).' },
        ...CONFIG,
        ...KEY,
      },
      required: ['listingSlug', 'tiers'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/group-buys', body, idempotencyKey);
    },
  },
  {
    name: 'get_group_buy',
    operation: 'getGroupBuy',
    description: 'A group buy status: progress towards each tier, committed buyers (masked), time left, revenue at the current tier, the activity feed. listings:read.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/group-buys/${enc(String(args.id))}`),
  },
  {
    name: 'update_group_buy',
    operation: 'updateGroupBuy',
    description: 'Edit a group buy. Copy, visibility, placement and per-buyer max any time; tiers, goal, minimum, payment mode and goal-miss only before anyone commits. listings:write.',
    inputSchema: { type: 'object', properties: { ...ID, ...CONFIG }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...patch } = args as Record<string, unknown> & { id: string };
      return apiPatch(`/v1/group-buys/${enc(id)}`, patch);
    },
  },
  {
    name: 'extend_group_buy',
    operation: 'createGroupBuyExtend',
    description: 'Move a group buy deadline later by N days (authorize pools at most 6 days from start, pay-now pools 30). listings:write.',
    inputSchema: { type: 'object', properties: { ...ID, days: { type: 'number', description: '1-14 days.' }, ...KEY }, required: ['id', 'days'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/group-buys/${enc(String(args.id))}/extend`, { days: args.days }, args.idempotencyKey as string | undefined),
  },
  {
    name: 'close_group_buy',
    operation: 'createGroupBuyClose',
    description: 'Close a group buy now: buyers pay the price reached (the minimum and goal-miss policy still apply). listings:write.',
    inputSchema: { type: 'object', properties: { ...ID, ...KEY }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/group-buys/${enc(String(args.id))}/close`, {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'cancel_group_buy',
    operation: 'createGroupBuyCancel',
    description: 'Cancel a group buy: every hold released and every charge refunded. listings:write.',
    inputSchema: { type: 'object', properties: { ...ID, ...KEY }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/group-buys/${enc(String(args.id))}/cancel`, {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'message_group_buy',
    operation: 'createGroupBuyMessage',
    description: 'Send a notification to every buyer committed to a group buy. listings:write.',
    inputSchema: {
      type: 'object',
      properties: { ...ID, title: { type: 'string', description: 'Up to 80 characters.' }, body: { type: 'string', description: 'Up to 1000 characters.' }, ...KEY },
      required: ['id', 'title', 'body'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/group-buys/${enc(String(args.id))}/message`, { title: args.title, body: args.body }, args.idempotencyKey as string | undefined),
  },
  {
    name: 'export_group_buy_participants',
    operation: 'getGroupBuyParticipants.csv',
    description: 'Every participant of a group buy as CSV: quantity, status, amounts and ship-to. orders:read.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/group-buys/${enc(String(args.id))}/participants.csv`),
  },
];
