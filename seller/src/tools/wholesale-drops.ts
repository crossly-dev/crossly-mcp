import { apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Trade drops and pre-books (docs/TRADE-PLATFORM.md W4 "Live / Drops"): a drop released only to the seller's approved
 * trade buyers or a catalog's audience, or a pre-book where trade buyers reserve quantity with a deposit at checkout
 * and the balance is invoiced on release. Seller tools use a PAT (wholesale:read / wholesale:write); the buyer tools
 * use a buyer token. Money in CENTS.
 */
const enc = encodeURIComponent;
type Args = Record<string, unknown> & { idempotencyKey?: string };
const split = (args: unknown) => {
  const { idempotencyKey, ...body } = (args ?? {}) as Args;
  return { idempotencyKey, body };
};

const DROP_ID = { type: 'string', description: 'Trade drop id (from list_trade_drops).' };
const DROP_FIELDS = {
  name: { type: 'string', description: 'Drop name buyers see (2-120 characters).' },
  description: { type: 'string', description: 'The drop’s text shown to trade buyers: what it is and any terms.' },
  dropAt: { type: 'string', description: 'When the drop opens (ISO 8601 with offset): listings go live and reservations open.' },
  endsAt: { type: 'string', description: 'Optional close time (ISO 8601).' },
  audience: { type: 'string', enum: ['trade', 'catalog'], description: 'trade = your approved trade buyers (account terms or a customer group); catalog = whoever can open audienceCatalogId.' },
  audienceCatalogId: { type: 'string', description: 'Your catalog id, when audience is catalog.' },
  depositBps: { type: 'integer', minimum: 100, maximum: 9900, description: 'Pre-book deposit taken at checkout, basis points of the line (2500 = 25%).' },
  shipBy: { type: 'string', description: 'Pre-book: expected ship date, YYYY-MM-DD.' },
  balanceNetDays: { type: 'integer', minimum: 0, maximum: 90, description: 'Pre-book: days the balance invoice gives the buyer (0 = due on receipt).' },
  perCustomerLimit: { type: 'integer', minimum: 1, description: 'Most units one buyer may reserve or buy.' },
  listingIds: { type: 'array', items: { type: 'string' }, description: 'Your listing ids, each already on Crossly (replaces the set).' },
  platformListingIds: { type: 'array', items: { type: 'string' }, description: 'Or your Crossly platform listing ids instead of listingIds (replaces the set).' },
};

export const wholesaleDropTools: ToolDef[] = [
  {
    name: 'list_trade_drops',
    operation: 'listWholesaleDrops',
    description:
      'Your trade drops and pre-books: audience, kind (release | prebook), deposit, ship date, status and, for a pre-book, reservation totals ' +
      '(buyers, units, deposits taken, balances awaiting release). Scope wholesale:read.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['draft', 'scheduled', 'live', 'sold_out', 'ended', 'cancelled'],
          description:
            'Only drops in this state: draft (not scheduled), scheduled (goes live at dropAt), live (open to orders or reservations), sold_out (no quantity left), ended (past its end), cancelled.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/wholesale/drops', args as Record<string, unknown>),
  },
  {
    name: 'get_trade_drop',
    operation: 'getWholesaleDrop',
    description: 'One trade drop: its listings and, for a pre-book, every reservation (buyer, item, quantity, deposit, balance, status, balance invoice). Scope wholesale:read.',
    inputSchema: { type: 'object', properties: { dropId: DROP_ID }, required: ['dropId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/drops/${enc(String(args.dropId))}`),
  },
  {
    name: 'create_trade_drop',
    operation: 'createWholesaleDrop',
    description:
      'Create a draft trade drop. kind release = trade buyers order at go-live; kind prebook = they reserve quantity now with a deposit ' +
      '(depositBps, shipBy required) and you invoice the balance on release (release_trade_drop). A pre-book makes its listings pre-orders. ' +
      'Schedule it with update_trade_drop status "scheduled". Confirm the deposit and audience with the seller first. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: { ...DROP_FIELDS, kind: { type: 'string', enum: ['release', 'prebook'], description: 'Default release. Set on create only.' }, ...IDEMPOTENCY_PROP },
      required: ['name', 'dropAt', 'audience'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, body } = split(args);
      return apiPost('/v1/wholesale/drops', body, idempotencyKey);
    },
  },
  {
    name: 'update_trade_drop',
    operation: 'updateWholesaleDrop',
    description:
      'Edit a trade drop (any create field but kind), schedule it (status "scheduled", dropAt in the future) or cancel it (status "cancelled"). ' +
      'A live drop can only be cancelled or have endsAt / perCustomerLimit changed. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        dropId: DROP_ID,
        ...DROP_FIELDS,
        status: {
          type: 'string',
          enum: ['draft', 'scheduled', 'cancelled'],
          description: 'draft = back to an unscheduled draft; scheduled = goes live at dropAt (must be in the future); cancelled = cancel the drop.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['dropId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, body } = split(args);
      const { dropId, ...rest } = body as { dropId: string };
      return apiPatch(`/v1/wholesale/drops/${enc(dropId)}`, rest, idempotencyKey);
    },
  },
  {
    name: 'release_trade_drop',
    operation: 'createWholesaleDropRelease',
    description:
      'Release a live pre-book once the stock is in: every reserved balance becomes an invoice on account to its buyer (emailed, due on the ' +
      'drop balance terms) and the drop ends. Safe to retry. This bills buyers: confirm with the seller first. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { dropId: DROP_ID, ...IDEMPOTENCY_PROP }, required: ['dropId'], additionalProperties: false },
    handler: (args) => {
      const { idempotencyKey, body } = split(args);
      return apiPost(`/v1/wholesale/drops/${enc(String(body.dropId))}/release`, {}, idempotencyKey);
    },
  },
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
