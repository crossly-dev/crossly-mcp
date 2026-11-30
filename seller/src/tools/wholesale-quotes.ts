import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Wholesale quotes (RFQ) and freight requests, seller side (docs/TRADE-PLATFORM.md W3). Buyers ask for a quote on
 * Crossly; you answer with a unit price in CENTS per item and an expiry, or decline. An accepted quote fills the
 * buyer's cart at your prices until it expires.
 */
const enc = encodeURIComponent;
type Args = Record<string, unknown> & { idempotencyKey?: string };
const split = (args: unknown) => {
  const { idempotencyKey, ...body } = (args ?? {}) as Args;
  return { idempotencyKey, body };
};

export const wholesaleQuoteTools: ToolDef[] = [
  {
    name: 'list_wholesale_quotes',
    operation: 'listWholesaleQuotes',
    description:
      'Quote requests (RFQ) from trade buyers: buyer, items with quantity and target price, your quoted prices and expiry. ' +
      'status: open (waiting on you or the buyer) | all | requested | answered | accepted | declined | withdrawn | expired. Scope wholesale:read.',
    inputSchema: { type: 'object', properties: { status: { type: 'string', description: 'open | all | requested | answered | accepted | declined | withdrawn | expired. Default all.' } }, additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/quotes`, args as Record<string, unknown>),
  },
  {
    name: 'get_wholesale_quote',
    operation: 'getWholesaleQuote',
    description: 'One quote request with its items (each item id is what answer_wholesale_quote prices). Scope wholesale:read.',
    inputSchema: { type: 'object', properties: { quoteId: { type: 'string', description: 'Quote id (from list_wholesale_quotes).' } }, required: ['quoteId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/quotes/${enc(String(args.quoteId))}`),
  },
  {
    name: 'answer_wholesale_quote',
    operation: 'createWholesaleQuoteAnswer',
    description:
      'Answer (or revise) a quote: items [{ itemId, unitPriceCents }] for the items you quote (left-out items are not quoted), ' +
      'expiresAt as ISO with offset, at most 90 days out, and an optional note. The buyer is notified. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        quoteId: { type: 'string', description: 'Quote id (from list_wholesale_quotes).' },
        items: {
          type: 'array',
          minItems: 1,
          description: 'One entry per item you price: the quote item id and a unit price in CENTS.',
          items: {
            type: 'object',
            properties: { itemId: { type: 'string' }, unitPriceCents: { type: 'integer', minimum: 1 } },
            required: ['itemId', 'unitPriceCents'],
            additionalProperties: false,
          },
        },
        expiresAt: { type: 'string', description: 'ISO 8601 with offset, e.g. 2026-12-31T23:59:00Z.' },
        note: { type: 'string', description: 'A note the buyer sees with your prices.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['quoteId', 'items', 'expiresAt'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, body } = split(args);
      const { quoteId, ...rest } = body as { quoteId: string };
      return apiPost(`/v1/wholesale/quotes/${enc(quoteId)}/answer`, rest, idempotencyKey);
    },
  },
  {
    name: 'decline_wholesale_quote',
    operation: 'createWholesaleQuoteDecline',
    description: 'Decline a quote request with an optional reason the buyer sees. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: { quoteId: { type: 'string', description: 'Quote id (from list_wholesale_quotes).' }, reason: { type: 'string', description: 'Why, shown to the buyer (optional).' }, ...IDEMPOTENCY_PROP },
      required: ['quoteId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, body } = split(args);
      const { quoteId, ...rest } = body as { quoteId: string };
      return apiPost(`/v1/wholesale/quotes/${enc(quoteId)}/decline`, rest, idempotencyKey);
    },
  },
  {
    name: 'list_wholesale_freight_requests',
    operation: 'listWholesaleFreightRequests',
    description: 'Freight (LTL) quote requests from buyers whose order is over your pallet threshold. Scope wholesale:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/wholesale/freight-requests`),
  },
  {
    name: 'answer_wholesale_freight_request',
    operation: 'createWholesaleFreightRequestAnswer',
    description: 'Answer an open freight request with a figure in CENTS and an optional note; the buyer is notified. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: { requestId: { type: 'string', description: 'Freight request id (from list_wholesale_freight_requests).' }, quotedCents: { type: 'integer', minimum: 1, description: 'Your freight figure in CENTS.' }, note: { type: 'string', description: 'Carrier, transit time or anything the buyer should know.' }, ...IDEMPOTENCY_PROP },
      required: ['requestId', 'quotedCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, body } = split(args);
      const { requestId, ...rest } = body as { requestId: string };
      return apiPost(`/v1/wholesale/freight-requests/${enc(requestId)}/answer`, rest, idempotencyKey);
    },
  },
];
