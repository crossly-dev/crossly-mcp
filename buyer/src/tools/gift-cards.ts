import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Buyer gift cards — list, credit, redeem.
 *
 * Needs a BUYER token scoped buyer:giftcards:read / buyer:giftcards:write.
 * Buying one (`purchase_gift_card`) stays in the seller MCP server: this server
 * exposes no tool whose verb is a purchase. A code is never in any response (it
 * is emailed to the recipient), so there is nothing to "fetch the code" with.
 */
export const giftCardTools: ToolDef[] = [
  {
    name: 'list_my_gift_cards',
    description:
      'Gift cards the buyer BOUGHT, newest first: amount, recipient, status (active / redeemed / void / expired), '
      + 'delivery date and expiry. Codes are masked unless the buyer sent the card to their own email. '
      + 'Requires buyer:giftcards:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/gift-cards'),
  },
  {
    name: 'get_gift_card_credit',
    description:
      'Gift card credit on the buyer\'s own account: one row per redeemed card with what is left and when it '
      + 'expires; meta.giftCreditCents is the unspent total in CENTS and meta.nextExpiresAt the soonest lapse. '
      + 'Spending at checkout uses gift credit first. Requires buyer:giftcards:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/gift-cards/credit'),
  },
  {
    name: 'redeem_gift_card',
    description:
      'Redeem a Crossly gift card code (CRX-XXXX-XXXX-XXXX) into the buyer\'s OWN balance, spendable at checkout. '
      + 'One redemption per card; the credit keeps the card\'s expiry date. Refusals: 404 invalid_code, '
      + '409 already_redeemed / not_paid / void / expired. Requires buyer:giftcards:write.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The gift card code, with or without dashes.' },
        idempotencyKey: {
          type: 'string',
          description: 'Optional. Replays the original answer if the same key is sent again within 24h.',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/buyer/gift-cards/redeem', body, idempotencyKey);
    },
  },
];
