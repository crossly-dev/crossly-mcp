import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Wholesale buying tools (docs/TRADE-PLATFORM.md W3): quotes (RFQ), saved order sheets, reorder, CSV / PO
 * validation, the trade view of the cart, suppliers and the aged statement.
 *
 * NOTHING HERE SPENDS MONEY. accept_wholesale_quote fills the cart at the quoted prices; paying is checkout on
 * Crossly with the person present. Money is integer CENTS.
 */
const id = { type: 'string', description: 'The id (uuid), from the matching list tool.' } as const;
const idOnly = { type: 'object' as const, properties: { id }, required: ['id'], additionalProperties: false };
const none = { type: 'object', properties: {}, additionalProperties: false } as const;
const enc = (v: unknown) => encodeURIComponent(String(v));

const sheetLine = {
  type: 'object',
  properties: {
    platformListingId: { type: 'string' },
    listingVariantId: { type: 'string' },
    catalogId: { type: 'string' },
    quantity: { type: 'integer', minimum: 1 },
  },
  required: ['platformListingId', 'quantity'],
  additionalProperties: false,
} as const;

export const wholesaleTools: ToolDef[] = [
  {
    name: 'list_my_wholesale_quotes',
    description:
      'The person\'s requests for a quote (RFQ) to wholesale sellers, with each item, the seller\'s quoted unit price ' +
      'in cents and the expiry. status: open | all | requested | answered | accepted | declined | withdrawn | expired. ' +
      'Requires buyer:cart:read.',
    inputSchema: { type: 'object', properties: { status: { type: 'string', description: 'open | all | requested | answered | accepted | declined | withdrawn | expired. Default all.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/buyer/wholesale/quotes', { status: args.status }),
  },
  {
    name: 'request_wholesale_quote',
    description:
      'Ask ONE wholesale seller for a quote: items [{ platformListingId, listingVariantId?, quantity, targetUnitPriceCents? }] ' +
      'all from that seller, plus an optional catalogId, note and poReference. The seller answers with prices and an expiry. ' +
      'Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description: 'What to quote, all from ONE seller: platformListingId, optional listingVariantId (an option), quantity, optional targetUnitPriceCents.',
          items: {
            type: 'object',
            properties: {
              platformListingId: { type: 'string' },
              listingVariantId: { type: 'string' },
              quantity: { type: 'integer', minimum: 1 },
              targetUnitPriceCents: { type: 'integer', minimum: 1 },
            },
            required: ['platformListingId', 'quantity'],
            additionalProperties: false,
          },
        },
        catalogId: { type: 'string', description: 'The seller catalog the items come from (optional; trade terms and access follow it).' },
        note: { type: 'string', description: 'Note to the seller: delivery window, packaging, anything that changes the price.' },
        poReference: { type: 'string', description: "The buyer's purchase-order reference." },
      },
      required: ['items'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/wholesale/quotes', args),
  },
  {
    name: 'get_my_wholesale_quote',
    description: 'One of the person\'s quotes with its items, quoted prices and expiry. Requires buyer:cart:read.',
    inputSchema: idOnly,
    handler: (args) => apiGet(`/v1/buyer/wholesale/quotes/${enc(args.id)}`),
  },
  {
    name: 'accept_wholesale_quote',
    description:
      'Accept an ANSWERED quote: its priced items go into the cart at the quoted quantities, locked at the quoted prices ' +
      'until the quote expires (changing a line\'s quantity drops the lock). Charges nothing. Requires buyer:cart:write.',
    inputSchema: idOnly,
    handler: (args) => apiPost(`/v1/buyer/wholesale/quotes/${enc(args.id)}/accept`),
  },
  {
    name: 'withdraw_wholesale_quote',
    description: 'Withdraw a quote request that is still requested or answered. Requires buyer:cart:write.',
    inputSchema: idOnly,
    handler: (args) => apiPost(`/v1/buyer/wholesale/quotes/${enc(args.id)}/withdraw`),
  },
  {
    name: 'list_my_order_sheets',
    description: 'The person\'s saved wholesale order sheets (one seller each). Requires buyer:cart:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/wholesale/order-sheets'),
  },
  {
    name: 'get_my_order_sheet',
    description:
      'One order sheet priced TODAY at its quantities, with stock, trade terms (MOQ, case pack, lead time) and flags ' +
      '(unavailable, out_of_stock, short_stock, price_hidden, needs_option). Requires buyer:cart:read.',
    inputSchema: idOnly,
    handler: (args) => apiGet(`/v1/buyer/wholesale/order-sheets/${enc(args.id)}`),
  },
  {
    name: 'save_order_sheet',
    description: 'Save an order sheet: a name and lines from ONE seller, optional poReference and note. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'A name for the sheet, e.g. "Spring restock".' },
        lines: { type: 'array', minItems: 1, maxItems: 500, items: sheetLine, description: 'Lines from ONE seller: platformListingId, optional listingVariantId and catalogId, quantity.' },
        catalogId: { type: 'string', description: 'The catalog the sheet orders from (optional).' },
        poReference: { type: 'string', description: 'A PO reference to carry into the cart.' },
        note: { type: 'string', description: 'A private note on the sheet.' },
      },
      required: ['name', 'lines'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/wholesale/order-sheets', args),
  },
  {
    name: 'update_order_sheet',
    description: 'Rename an order sheet, change its PO reference or note, or replace its lines. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id,
        name: { type: 'string', description: 'New name.' },
        lines: { type: 'array', maxItems: 500, items: sheetLine, description: 'Replaces every line of the sheet.' },
        poReference: { type: 'string', description: 'New PO reference.' },
        note: { type: 'string', description: 'New note.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id: sheetId, ...body }) => apiPatch(`/v1/buyer/wholesale/order-sheets/${enc(sheetId)}`, body),
  },
  {
    name: 'delete_order_sheet',
    description: 'Delete a saved order sheet. Requires buyer:cart:write.',
    inputSchema: idOnly,
    handler: (args) => apiDelete(`/v1/buyer/wholesale/order-sheets/${enc(args.id)}`),
  },
  {
    name: 'list_my_wholesale_orders',
    description: 'The person\'s past wholesale orders, newest first: the starting point for a reorder. Requires buyer:orders:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/wholesale/orders'),
  },
  {
    name: 'reorder_wholesale_order',
    description:
      'Buy again: a past wholesale order (purchase or order id) as order-sheet lines at the same quantities, priced today, ' +
      'out-of-stock flagged. Adds nothing to the cart. Requires buyer:orders:read.',
    inputSchema: idOnly,
    handler: (args) => apiGet(`/v1/buyer/wholesale/reorder/${enc(args.id)}`),
  },
  {
    name: 'validate_wholesale_upload',
    description:
      'Match parsed CSV / PO rows [{ line, sku, quantity }] to one catalog by SKU (item or option SKU, or the listing slug). ' +
      'Returns the matched lines priced today and the unmatched rows by line. Requires buyer:cart:read.',
    inputSchema: {
      type: 'object',
      properties: {
        catalogId: { type: 'string', description: 'The catalog to match against (from list_my_suppliers).' },
        rows: {
          type: 'array',
          maxItems: 1000,
          description: 'The parsed file: line number in the file, SKU, whole quantity.',
          items: {
            type: 'object',
            properties: { line: { type: 'integer' }, sku: { type: 'string' }, quantity: { type: 'integer', minimum: 1 } },
            required: ['line', 'sku', 'quantity'],
            additionalProperties: false,
          },
        },
      },
      required: ['catalogId', 'rows'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/wholesale/upload/validate', args),
  },
  {
    name: 'get_my_wholesale_cart',
    description:
      'The cart grouped per seller: trade terms, order-minimum progress, every rule the cart breaks (what checkout would refuse), ' +
      'PO reference, quote-locked lines, and the allowed payment methods, deposit and freight threshold. Requires buyer:cart:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/wholesale/cart'),
  },
  {
    name: 'set_wholesale_po_reference',
    description: 'Set the PO reference for one seller\'s group in the cart (empty clears it). Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: { sellerUserId: { type: 'string', description: "The seller group's sellerUserId (from get_my_wholesale_cart)." }, poReference: { type: 'string', description: 'The PO reference; empty clears it.' } },
      required: ['sellerUserId', 'poReference'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/buyer/wholesale/cart/po', args),
  },
  {
    name: 'list_my_suppliers',
    description:
      'The wholesale sellers the person trades with: catalogs they can open, their terms (net days, credit limit, discount), ' +
      'customer groups and what they owe each. Requires buyer:orders:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/wholesale/suppliers'),
  },
  {
    name: 'get_my_trade_statement',
    description:
      'Open trade balances per seller in aging buckets (current, 1-30, 31-60, 61-90, 90+ days past due) with the invoices ' +
      'behind them. Requires buyer:orders:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/wholesale/statement'),
  },
  {
    name: 'list_my_freight_requests',
    description:
      'The person\'s freight (LTL) quote requests to wholesale sellers: status open | quoted | closed and the seller\'s ' +
      'figure in cents once quoted. Requires buyer:cart:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/wholesale/freight-requests'),
  },
  {
    name: 'request_freight_quote',
    description:
      'Ask one seller to quote freight for their lines in the cart, when get_my_wholesale_cart says the group is over the ' +
      'seller\'s pallet threshold. One open request per seller. Never charges. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        sellerUserId: { type: 'string', description: "The seller group's sellerUserId (from get_my_wholesale_cart)." },
        weightLbs: { type: 'integer', minimum: 1, description: 'The order weight in pounds, if known (the cart reports an estimate).' },
        shipTo: {
          type: 'object',
          description: 'Where it ships: postalCode and 2-letter country required; city, region, liftgate and dock optional.',
          properties: {
            postalCode: { type: 'string' },
            country: { type: 'string' },
            city: { type: 'string' },
            region: { type: 'string' },
            liftgate: { type: 'boolean' },
            dock: { type: 'boolean' },
          },
          required: ['postalCode', 'country'],
          additionalProperties: false,
        },
        note: { type: 'string', description: 'Anything the seller should know (dock hours, appointment needed).' },
      },
      required: ['sellerUserId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/wholesale/freight-requests', args),
  },
  {
    name: 'get_catalog_application_form',
    description:
      'What a store\'s wholesale catalog asks of an applicant: resale certificate (and accepted states), tax id, the seller\'s ' +
      'custom questions, and the person\'s business info pre-filled. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        storeSlug: { type: 'string', description: 'The store\'s slug (crossly.net/shop/s/<storeSlug>).' },
        catalogSlug: { type: 'string', description: 'The catalog\'s slug within that store.' },
      },
      required: ['storeSlug', 'catalogSlug'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/buyer/wholesale/catalogs/${enc(args.storeSlug)}/${enc(args.catalogSlug)}/apply`),
  },
  {
    name: 'apply_to_wholesale_catalog',
    description:
      'Apply to a store\'s wholesale catalog with answers to the seller\'s questions (from get_catalog_application_form). ' +
      'The seller\'s requirements are enforced; the seller reviews the request. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        storeSlug: { type: 'string', description: 'The store\'s slug.' },
        catalogSlug: { type: 'string', description: 'The catalog\'s slug within that store.' },
        message: { type: 'string', description: 'A short note to the seller.' },
        answers: {
          type: 'array',
          description: 'Answers to the seller\'s questions: [{ id, value }] with the question ids from the form.',
          items: { type: 'object', properties: { id: { type: 'string' }, value: { type: 'string' } }, required: ['id', 'value'], additionalProperties: false },
        },
        resaleCertUrl: { type: 'string', description: 'A URL of the resale certificate (the one on file is used when omitted).' },
        resaleCertState: { type: 'string', description: 'Two-letter state the certificate is from, when the seller limits states.' },
        taxId: { type: 'string', description: 'EIN or VAT number (the one on file is used when omitted).' },
      },
      required: ['storeSlug', 'catalogSlug'],
      additionalProperties: false,
    },
    handler: ({ storeSlug, catalogSlug, ...body }) =>
      apiPost(`/v1/buyer/wholesale/catalogs/${enc(storeSlug)}/${enc(catalogSlug)}/apply`, body),
  },
];
