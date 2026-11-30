import { apiGet, apiPost, apiPut } from '../api.js';
import type { ToolDef } from './types.js';

/**
 * Store credit, seller side: buyers' balances at your store, issuing and adjusting credit, an account's entry history
 * and the store's policy (expiry, return bonus). Over /v1/store-credit/* (api-v1 write/store-credit.ts). Store credit
 * is the store's own money, spent automatically on its items at checkout; it is not Crossly Bucks.
 */
const enc = encodeURIComponent;
const str = (description: string) => ({ type: 'string', description });
const int = (description: string) => ({ type: 'integer', description });

export const storeCreditTools: ToolDef[] = [
  {
    name: 'store_credit_list',
    description: 'Buyers with store credit at your store, biggest balance first: balance (cents), the soonest expiry, last movement; meta.totalCents is the credit outstanding. `q` searches the buyer name. customers:read.',
    inputSchema: { type: 'object', properties: { q: str('Search the buyer name.'), limit: int('1-200, default 50.'), offset: int('Skip this many.') }, additionalProperties: false },
    handler: (args) => apiGet('/v1/store-credit', args as Record<string, unknown>),
  },
  {
    name: 'store_credit_issue',
    description: 'Issue store credit to a buyer who has bought from you (amountCents, in CENTS). reason: goodwill (default), return, loyalty_reward or gift_card. Expires per the store policy unless expiresAt is given (null = never). The idempotency key makes a retry issue once. Logged to Activity. customers:write.',
    inputSchema: {
      type: 'object',
      properties: {
        buyerId: str('The buyer user id (from list_customers or store_credit_list).'),
        amountCents: int('Credit to give, in cents (1-1000000).'),
        reason: { type: 'string', enum: ['goodwill', 'return', 'loyalty_reward', 'gift_card'], description: 'Why it is issued.' },
        note: str('A note kept on the entry (up to 500 characters).'),
        expiresAt: { type: ['string', 'null'], description: 'ISO date-time it expires, or null for never; omit to use the store policy.' },
        idempotency: str('A unique key for this issue: the same key never issues twice.'),
      },
      required: ['buyerId', 'amountCents'],
      additionalProperties: false,
    },
    handler: ({ idempotency, ...body }) => apiPost('/v1/store-credit', body, idempotency ? String(idempotency) : undefined),
  },
  {
    name: 'store_credit_customer',
    description: "A buyer's store credit account at your store (balance in cents, expiry), or null when they hold none. customers:read.",
    inputSchema: { type: 'object', properties: { buyerId: str('The buyer user id (from list_customers or store_credit_list).') }, required: ['buyerId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/store-credit/customers/${enc(String(args.buyerId))}`),
  },
  {
    name: 'store_credit_customer_by_handle',
    description: 'The Crossly buyer behind a customer handle (from your Crossly orders under it) and their store credit account: { buyerId, account }, nulls when the handle has no single Crossly buyer. customers:read.',
    inputSchema: { type: 'object', properties: { handle: str('The customer handle, as list_customers shows it.') }, required: ['handle'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/store-credit/customers/by-handle/${enc(String(args.handle))}`),
  },
  {
    name: 'store_credit_get',
    description: 'One store credit account with its entry history: issued, spent at checkout, returned on refunds, expired, adjusted. customers:read.',
    inputSchema: { type: 'object', properties: { id: str('The account id (from store_credit_list).') }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/store-credit/accounts/${enc(String(args.id))}`),
  },
  {
    name: 'store_credit_adjust',
    description: 'Adjust a store credit balance up or down by deltaCents (never below 0), with a note. Logged to Activity. customers:write.',
    inputSchema: {
      type: 'object',
      properties: { id: str('The account id.'), deltaCents: int('Signed cents: positive adds credit, negative takes it away.'), note: str('Why.'), idempotency: str('A unique key: the same key never applies twice.') },
      required: ['id', 'deltaCents'],
      additionalProperties: false,
    },
    handler: ({ id, idempotency, ...body }) => apiPost(`/v1/store-credit/accounts/${enc(String(id))}/adjust`, body, idempotency ? String(idempotency) : undefined),
  },
  {
    name: 'store_credit_policy',
    description: 'Read the store credit policy: expiryDays (null = credit never expires) and returnBonusBps (the bonus on returns refunded as store credit). customers:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/store-credit/policy'),
  },
  {
    name: 'store_credit_save_policy',
    description: 'Replace the store credit policy: expiryDays 1-3650 or null for never, returnBonusBps 0-5000 (1000 = +10%). Applies to credit issued from now on. customers:write.',
    inputSchema: {
      type: 'object',
      properties: { expiryDays: { type: ['integer', 'null'], description: 'Days issued credit lasts, or null.' }, returnBonusBps: int('Bonus in basis points on a return refunded as credit.') },
      required: ['expiryDays', 'returnBonusBps'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/store-credit/policy', args),
  },
];
