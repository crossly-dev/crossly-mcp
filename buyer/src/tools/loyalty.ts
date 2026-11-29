import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Loyalty club tools, typed (docs/TRADE-PLATFORM.md §D4 "Buyer side"): the clubs the person is in with their tier,
 * progress to the next tier and how to reach it, the typed perks they hold and their history; one seller's club with
 * its join mode; join and leave; the points history (E2) and the rewards shelf, where points buy typed perks (E3).
 * Nothing here spends money (redeeming spends points only).
 */
const seller = { type: 'string', description: 'The seller\'s user id (uuid), from a listing or store.' } as const;
const bySeller = { type: 'object' as const, properties: { sellerUserId: seller }, required: ['sellerUserId'], additionalProperties: false };
const enc = (v: unknown) => encodeURIComponent(String(v));
const club = { type: 'string', description: 'The club id (uuid), from list_my_loyalty_clubs.' } as const;
const byClub = { type: 'object' as const, properties: { clubId: club }, required: ['clubId'], additionalProperties: false };

export const loyaltyTools: ToolDef[] = [
  {
    name: 'list_my_loyalty_clubs',
    description:
      'The loyalty clubs the person belongs to: the tier they hold, their standing (spend, orders or points, the club\'s ' +
      'measure), progress to the next tier with a plain "how to reach it", the typed perks they hold now (status active, ' +
      'pending or failed) and recent history. Requires buyer:follows:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/loyalty'),
  },
  {
    name: 'get_seller_loyalty_club',
    description:
      'One seller\'s loyalty club: each tier with its threshold and typed perks (label + help), the join mode ' +
      '(automatic, opt_in, invite) and the person\'s standing. null when the seller runs none. Requires buyer:catalog:read.',
    inputSchema: bySeller,
    handler: (args) => apiGet(`/v1/buyer/sellers/${enc(args.sellerUserId)}/loyalty`),
  },
  {
    name: 'join_seller_loyalty_club',
    description:
      'Join a seller\'s loyalty club for the person (free; invite-only clubs take invited buyers only). Their tier and ' +
      'its perks are granted at once. Requires buyer:follows:write.',
    inputSchema: bySeller,
    handler: (args) => apiPost(`/v1/buyer/sellers/${enc(args.sellerUserId)}/loyalty/join`, {}),
  },
  {
    name: 'leave_seller_loyalty_club',
    description: 'Leave a seller\'s loyalty club. The perks it granted stop applying. Requires buyer:follows:write.',
    inputSchema: bySeller,
    handler: (args) => apiDelete(`/v1/buyer/sellers/${enc(args.sellerUserId)}/loyalty/join`),
  },
  {
    name: 'list_my_loyalty_points',
    description: "The person's points history at one club (clubId from list_my_loyalty_clubs): purchases, hunt prizes, event check-ins, photo reviews, group buys and rewards redeemed. Requires buyer:follows:read.",
    inputSchema: byClub,
    handler: (args) => apiGet(`/v1/buyer/loyalty/${enc(args.clubId)}/points`),
  },
  {
    name: 'list_loyalty_rewards_shelf',
    description: "A club's rewards shelf: each reward's perk, points cost, stock left, whether the person can redeem it now and why not, their balance, and what they already redeemed. Requires buyer:follows:read.",
    inputSchema: byClub,
    handler: (args) => apiGet(`/v1/buyer/loyalty/${enc(args.clubId)}/rewards`),
  },
  {
    name: 'redeem_loyalty_reward',
    description:
      "Spend the person's points on a reward (confirm with them first: points are spent). The idempotency key is required; a " +
      'retry with the same key answers the same redemption. A price reward answers a single-use code for checkout. ' +
      'Requires buyer:follows:write.',
    inputSchema: {
      type: 'object',
      properties: { clubId: club, rewardId: { type: 'string', description: 'The reward id from list_loyalty_rewards_shelf.' }, idempotency: { type: 'string', description: 'A unique key for this redemption.' } },
      required: ['clubId', 'rewardId', 'idempotency'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/buyer/loyalty/${enc(args.clubId)}/rewards/${enc(args.rewardId)}/redeem`, {}, String(args.idempotency)),
  },
];
