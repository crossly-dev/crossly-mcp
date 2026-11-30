import { apiDelete, apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Buyer offers and auctions, plus the account badge counts.
 *
 * Needs a BUYER token (an Atlas access token, scoped `buyer:*`).
 *
 * Bidding spends money (a winning bid is charged when the auction closes,
 * with nobody present), so `bid_on_auction` and `manage_auction_bid` stay in
 * the seller MCP server; this server only reads auctions and answers offers.
 *
 * Verbs that hit DIFFERENT HTTP methods dispatch through a function declared
 * above the array rather than inline, so the v1-parity scanner (which pairs
 * every verb and path inside one handler) cannot cross them.
 */

function answerOffer(args: Record<string, unknown>): Promise<unknown> {
  const { id, action, counterCents, idempotencyKey } = args as {
    id: string;
    action: 'accept' | 'decline' | 'counter' | 'withdraw';
    counterCents?: number;
    idempotencyKey?: string;
  };
  if (action === 'withdraw') return apiDelete(`/v1/buyer/offers/${encodeURIComponent(id)}`, idempotencyKey);
  const body = action === 'counter' ? { action, counterCents } : { action };
  return apiPost(`/v1/buyer/offers/${encodeURIComponent(id)}/respond`, body, idempotencyKey);
}

export const commerceTools: ToolDef[] = [
  {
    name: 'list_my_offers',
    description:
      'The offers this buyer has made, newest first (last 100). `awaitingBuyer: true` is a SELLER COUNTER waiting '
      + 'on the buyer — answer it with answer_my_offer. `redeemable: true` is an accepted price the buyer can pay '
      + 'for on Crossly. Amounts are integer cents. Requires buyer:offers:read.',
    inputSchema: {
      type: 'object',
      properties: {
        awaitingBuyer: {
          type: 'boolean',
          description: 'true returns only seller counters waiting on the buyer.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { awaitingBuyer } = args as { awaitingBuyer?: boolean };
      return apiGet('/v1/buyer/offers', awaitingBuyer === undefined ? {} : { awaitingBuyer: String(awaitingBuyer) });
    },
  },
  {
    name: 'answer_my_offer',
    description:
      'Answer a seller counteroffer, or withdraw an offer the seller has not answered. '
      + '`accept` charges NOTHING — it opens a 48-hour window for the buyer to pay on Crossly. '
      + '`counter` needs counterCents below the seller price and becomes a new offer waiting on the seller. '
      + '`withdraw` only works while the offer is still pending. Requires buyer:offers:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Offer id, from list_my_offers.' },
        action: {
          type: 'string',
          enum: ['accept', 'decline', 'counter', 'withdraw'],
          description:
            'accept/decline/counter answer a seller counter (awaitingBuyer: true); withdraw takes back '
            + 'an offer of yours the seller has not answered.',
        },
        counterCents: {
          type: 'integer',
          description: 'Required for counter: your price for the whole set in CENTS (integer) - 4500 is $45.00.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'action'],
      additionalProperties: false,
    },
    handler: (args) => answerOffer(args),
  },
  {
    name: 'list_my_auctions',
    description:
      'Auctions the buyer has bid in. `leading` says whether they currently hold the high bid; `paid: false` on a '
      + 'won auction means the automatic charge has not gone through (the buyer pays it on Crossly). '
      + 'Requires buyer:auctions:read.',
    inputSchema: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          enum: ['bidding', 'won', 'lost'],
          description: 'bidding = still running (default); won = the buyer won; lost = ended, someone else won.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/buyer/auctions', args as Record<string, unknown>),
  },
  {
    name: 'get_auction_activity',
    description:
      'One auction from the buyer\'s side. view "me": their maximum bid, whether they lead, won, and must pay. '
      + 'view "bids": the bid history, highest first, other bidders anonymised. Requires buyer:auctions:read.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'The auction listing slug.' },
        view: {
          type: 'string',
          enum: ['me', 'bids'],
          description: 'me = where the buyer stands; bids = the anonymised bid history.',
        },
      },
      required: ['slug', 'view'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { slug, view } = args as { slug: string; view: 'me' | 'bids' };
      return view === 'bids'
        ? apiGet(`/v1/buyer/auctions/${encodeURIComponent(slug)}/bids`)
        : apiGet(`/v1/buyer/auctions/${encodeURIComponent(slug)}/me`);
    },
  },
  {
    name: 'get_buyer_badges',
    description:
      'The counts behind the buyer\'s account badge: unread seller messages, seller counters waiting on them, '
      + 'accepted offers to pay for, and orders to review. Cheap; a good first call. Requires buyer:profile:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/badges'),
  },
];
