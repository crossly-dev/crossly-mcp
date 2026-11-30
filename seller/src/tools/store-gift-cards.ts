import { storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Store gift cards (api routes/v1/write/store-gift-cards.ts): a store's OWN gift cards, sold on its site, issued
 * for giveaways, or won on a live show; they redeem to credit at that store. Codes are never returned: they exist
 * only in the recipient's email. Nothing here charges anyone.
 */
const id = { type: 'string', description: 'Gift card id (uuid).' };
const storefrontId = { type: 'string', description: 'Store id; omitted = your default store.' };

export const storeGiftCardTools: ToolDef[] = [
  {
    name: 'list_store_gift_cards',
    operation: 'listDiscountGiftCards',
    description:
      "The store's own gift cards, newest first (amount, sold/issued/live prize, status, recipient, masked code), with meta.summary: sold, issued, redeemed and the balance still outstanding.",
    inputSchema: { type: 'object', properties: { storefrontId }, additionalProperties: false },
    handler: (args) => storeGet('/v1/discounts/gift-cards', args as Record<string, unknown>),
  },
  {
    name: 'issue_store_gift_card',
    operation: 'createDiscountGiftCard',
    description:
      'Issue a store gift card without payment (a giveaway, a thank-you, a make-good). The code is emailed to the recipient (now, or at deliverAt) and redeems to credit at the store.',
    inputSchema: {
      type: 'object',
      properties: {
        amountCents: { type: 'integer', minimum: 100, maximum: 100000, description: 'Value in cents.' },
        recipientEmail: { type: 'string', description: 'Who gets the code.' },
        recipientName: { type: 'string', description: 'Their name, used in the email.' },
        message: { type: 'string', description: 'Up to 500 characters, shown in the email.' },
        deliverAt: { type: 'string', description: 'ISO date-time to send it; omitted = now (up to a year ahead).' },
        storefrontId,
      },
      required: ['amountCents', 'recipientEmail'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/discounts/gift-cards', args as Record<string, unknown>),
  },
  {
    name: 'get_store_gift_card_settings',
    operation: 'getDiscountGiftCardSetting',
    description: "The store's gift card settings: whether it sells them, preset amounts, custom min/max, expiry (null = never) and the buy panel's heading.",
    inputSchema: { type: 'object', properties: { storefrontId }, additionalProperties: false },
    handler: (args) => storeGet('/v1/discounts/gift-cards/settings', args as Record<string, unknown>),
  },
  {
    name: 'update_store_gift_card_settings',
    operation: 'updateDiscountGiftCardSetting',
    description:
      'Patch the store gift card settings. Amounts are $5–$1,000; expiryMonths is 60, 84, 120 or null (never; many US states forbid expiry under five years).',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Sell gift cards on the store’s site.' },
        presetsCents: { type: 'array', items: { type: 'integer' }, maxItems: 6, description: 'Up to 6 preset card amounts in CENTS (2500 = $25), each $5–$1,000 and inside minCents–maxCents.' },
        allowCustom: { type: 'boolean', description: 'Let a buyer type their own amount between minCents and maxCents.' },
        minCents: { type: 'integer', description: 'Smallest custom amount in CENTS (at least 500 = $5).' },
        maxCents: { type: 'integer', description: 'Largest custom amount in CENTS (at most 100000 = $1,000).' },
        expiryMonths: { type: ['integer', 'null'], enum: [60, 84, 120, null], description: 'Months until an unused card expires: 60, 84 or 120; null = never.' },
        headline: { type: 'string', description: 'The heading of the gift card buy panel on the store’s site.' },
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('PUT', '/v1/discounts/gift-cards/settings', args as Record<string, unknown>),
  },
  {
    name: 'void_store_gift_card',
    operation: 'createDiscountGiftCardVoid',
    description: 'Void an unredeemed store gift card so its code stops working. A redeemed card cannot be voided.',
    inputSchema: { type: 'object', properties: { id, storefrontId }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id: cardId, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/discounts/gift-cards/${encodeURIComponent(cardId)}/void`, rest);
    },
  },
  {
    name: 'resend_store_gift_card',
    operation: 'createDiscountGiftCardResend',
    description: 'Re-send a delivered, unredeemed store gift card to its recipient with a NEW code; the old code stops working.',
    inputSchema: { type: 'object', properties: { id, storefrontId }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id: cardId, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/discounts/gift-cards/${encodeURIComponent(cardId)}/resend`, rest);
    },
  },
];
