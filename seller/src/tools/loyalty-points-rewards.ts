import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import type { ToolDef } from './types.js';

/**
 * Loyalty points outside checkout (E2) and the rewards shelf (E3), seller side: a member's points history, a manual
 * points grant, and the shelf of typed perks members buy with points. Over /v1/loyalty/* (api-v1
 * write/loyalty-points-rewards.ts). The earn rules themselves are part of save_loyalty_program.
 */
const enc = encodeURIComponent;
const str = (description: string) => ({ type: 'string', description });
const int = (description: string) => ({ type: 'integer', description });
const REWARD_PROPS = {
  perk: { type: 'object', additionalProperties: true, description: 'The typed perk the member gets, {id, type, …} as in save_loyalty_tier (percent_off {percentBps}, amount_off {amountCents, minSubtotalCents}, free_shipping {minSubtotalCents}, early_access_drops {hours}, free_returns {windowDays}, …). A price perk is redeemed as a single-use code.' },
  pointsCost: int('What it costs in loyalty POINTS (1 or more), not money: no dollars or cents.'),
  perMemberLimit: { type: ['integer', 'null'], description: 'How many times one member may redeem it; null = no limit.' },
  stock: { type: ['integer', 'null'], description: 'How many there are across every member; null = unlimited.' },
  active: { type: 'boolean', description: 'Whether it shows on the shelf now.' },
};

export const loyaltyPointsRewardsTools: ToolDef[] = [
  {
    name: 'list_loyalty_member_points',
    operation: 'listLoyaltyProgramMemberPoints',
    description: 'A loyalty member’s points history, newest first: purchases, scavenger-hunt prizes, event check-ins, photo reviews, group buys, manual grants and rewards redeemed (negative). customers:read.',
    inputSchema: { type: 'object', properties: { id: str('The member id (from list_loyalty_members).') }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/loyalty/program/members/${enc(String(args.id))}/points`),
  },
  {
    name: 'grant_loyalty_points',
    operation: 'createLoyaltyProgramMemberPoint',
    description: 'Give a loyalty member points by hand (1-100,000). The idempotency key makes a retry award once. Raises their balance and lifetime points (a points tier may move), tells them, fires loyalty.points_awarded. customers:write.',
    inputSchema: { type: 'object', properties: { id: str('The member id.'), points: int('Points to give, 1-100000.'), idempotency: str('A unique key for this grant (required): the same key never awards twice.') }, required: ['id', 'points', 'idempotency'], additionalProperties: false },
    handler: ({ id, points, idempotency }) => apiPost(`/v1/loyalty/program/members/${enc(String(id))}/points`, { points }, String(idempotency)),
  },
  {
    name: 'list_loyalty_rewards',
    operation: 'listLoyaltyRewards',
    description: 'Your loyalty rewards shelf: each reward’s typed perk, points cost, stock left, per-member limit, active flag and how many were redeemed. customers:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/loyalty/rewards'),
  },
  {
    name: 'save_loyalty_reward',
    operation: 'updateLoyaltyRewardByRewardId',
    description: 'Add a reward to the shelf, or replace the one with this rewardId (lowercase letters, digits, - and _). Perks already redeemed stay with their buyers. customers:write.',
    inputSchema: { type: 'object', properties: { rewardId: str('The reward id, e.g. "ten-off".'), ...REWARD_PROPS }, required: ['rewardId', 'perk', 'pointsCost'], additionalProperties: false },
    handler: ({ rewardId, ...body }) => apiPut(`/v1/loyalty/rewards/${enc(String(rewardId))}`, body),
  },
  {
    name: 'delete_loyalty_reward',
    operation: 'deleteLoyaltyReward',
    description: 'Take a reward off the shelf. Members who redeemed it keep what they got. customers:write.',
    inputSchema: { type: 'object', properties: { rewardId: str('The reward id.') }, required: ['rewardId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/loyalty/rewards/${enc(String(args.rewardId))}`),
  },
];
