import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Trade drops and pre-books (docs/TRADE-PLATFORM.md W4 "Live / Drops"): a drop released only to the seller's approved
 * trade buyers or a catalog's audience, or a pre-book where trade buyers reserve quantity with a deposit at checkout
 * and the balance is invoiced on release. The buyer side; the seller tools stay in the seller MCP server. Money in
 * CENTS.
 */
const enc = encodeURIComponent;

export const tradeDropTools: ToolDef[] = [
  {
    name: 'buyer_trade_drops',
    description:
      'Buyer: the upcoming and live trade drops open to you (sellers you trade with, catalogs you can open). kind prebook = reserve with a ' +
      'deposit at checkout; the balance is invoiced when the seller releases. Needs a buyer token (buyer:catalog:read).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/wholesale/drops'),
  },
  {
    name: 'buyer_trade_drop',
    description: 'Buyer: one trade drop open to you, with its listings once live (add one to the cart by its slug to reserve or buy) and your reservations in it.',
    inputSchema: { type: 'object', properties: { dropId: { type: 'string', description: 'Trade drop id (from buyer_trade_drops).' } }, required: ['dropId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/buyer/wholesale/drops/${enc(String(args.dropId))}`),
  },
  {
    name: 'buyer_prebooks',
    description: 'Buyer: your pre-books with deposit paid, balance, status and the balance invoice once released. Needs buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/wholesale/prebooks'),
  },
];
