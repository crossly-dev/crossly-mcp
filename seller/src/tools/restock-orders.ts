import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Restock purchase orders: buy stock from a supplier (lines with a unit cost, plus shipping split into a landed
 * cost), receive it into inventory (each item's cost moves to the weighted average and the receipt posts to Books as
 * Inventory purchases), and optionally pay with Crossly Funding. These tools map onto /v1/restock-orders.
 */

const LINE_SCHEMA = {
  type: 'object',
  description: 'An existing item (inventoryItemId) or a new one (newItem, created when its first units are received).',
  properties: {
    inventoryItemId: { type: 'string', description: 'UUID of an inventory item to restock.' },
    newItem: {
      type: 'object',
      properties: { title: { type: 'string' }, sku: { type: 'string' } },
      required: ['title'],
      additionalProperties: false,
    },
    qty: { type: 'number', description: 'Units ordered (whole number, at least 1).' },
    unitCostCents: { type: 'number', description: 'What one unit costs, in cents, before shipping.' },
  },
  required: ['qty', 'unitCostCents'],
  additionalProperties: false,
};

const ORDER_FIELDS = {
  supplierName: { type: 'string', description: 'Who the stock is bought from.' },
  supplierUserId: {
    type: 'string',
    description: 'The supplier\'s Crossly account (a wholesaler that accepts Crossly Funding), when there is one.',
  },
  reference: { type: 'string', description: 'Your PO number or the supplier\'s order / invoice reference.' },
  shippingCents: { type: 'number', description: 'Shipping on the whole order, in cents: split over the lines by value.' },
  note: { type: 'string', description: 'A private note on the order.' },
  expectedAt: { type: 'string', description: 'When it should arrive, YYYY-MM-DD.' },
};

const enc = (v: unknown) => encodeURIComponent(v as string);

export const restockOrdersTools: ToolDef[] = [
  {
    name: 'list_restock_orders',
    description:
      'List the store\'s restock purchase orders, newest first, with `status` (draft, ordered, received, closed), ' +
      '`totalCents` (lines + shipping), `unitsReceived` of `unitsOrdered`, and `fundingDrawId` when paid with Crossly Funding.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['draft', 'ordered', 'received', 'closed'], description: 'Only orders in this status.' },
        limit: { type: 'number', description: 'At most this many (1-200, default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const query: Record<string, string> = {};
      if (typeof args.status === 'string') query.status = args.status;
      if (typeof args.limit === 'number') query.limit = String(args.limit);
      return apiGet('/v1/restock-orders', Object.keys(query).length > 0 ? query : undefined);
    },
  },
  {
    name: 'get_restock_order',
    description:
      'Get one restock purchase order with its lines (each with `outstandingQty` and `landedUnitCostCents`, the cost a ' +
      'unit is received at) and its receipts.',
    inputSchema: {
      type: 'object',
      properties: { orderId: { type: 'string', description: 'UUID of the order, from list_restock_orders (`id`).' } },
      required: ['orderId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/restock-orders/${enc(args.orderId)}`),
  },
  {
    name: 'create_restock_order',
    description:
      'Create a restock purchase order: a supplier and lines (an existing item or a new one, a quantity and a unit ' +
      'cost in cents), with optional shipping. It starts as a draft unless `status` is `ordered`. Nothing moves stock ' +
      'until it is received.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ORDER_FIELDS,
        lines: { type: 'array', items: LINE_SCHEMA, description: 'One to 200 lines.' },
        status: { type: 'string', enum: ['draft', 'ordered'], description: 'Default draft.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['supplierName', 'lines'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/restock-orders', body, idempotencyKey);
    },
  },
  {
    name: 'update_restock_order',
    description:
      'Edit a restock purchase order, send it (`status: ordered`) or close it (`status: closed`). Lines and the ' +
      'supplier change only on a draft; shipping only until the first receipt. Returns 409 `restock_order_locked` or ' +
      '`restock_order_closed` when the order no longer allows the change.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'UUID of the order.' },
        ...ORDER_FIELDS,
        lines: { type: 'array', items: LINE_SCHEMA, description: 'Replaces every line (a draft only).' },
        status: { type: 'string', enum: ['ordered', 'closed'], description: 'ordered = send the draft to the supplier; closed = nothing more is coming.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { orderId, idempotencyKey, ...body } = args as Record<string, unknown> & { orderId: string; idempotencyKey?: string };
      return apiPatch(`/v1/restock-orders/${enc(orderId)}`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_restock_order',
    description: 'Delete a draft restock purchase order. An order that was sent is closed instead (update_restock_order).',
    inputSchema: {
      type: 'object',
      properties: { orderId: { type: 'string', description: 'UUID of the draft.' }, ...IDEMPOTENCY_PROP },
      required: ['orderId'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/restock-orders/${enc(args.orderId)}`, args.idempotencyKey as string | undefined),
  },
  {
    name: 'receive_restock_order',
    description:
      'Receive units of a restock purchase order into stock: each line\'s units come into available stock (a new-item ' +
      'line creates its item), each item\'s cost moves to the weighted average with the landed unit cost, the receipt ' +
      'is posted to Books as Inventory purchases and the new quantities are pushed to the marketplaces. This changes ' +
      'live stock: do it only when the seller says the units arrived. Never more than a line still has due. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'UUID of the order.' },
        lines: {
          type: 'array',
          items: {
            type: 'object',
            properties: { lineId: { type: 'string' }, qty: { type: 'number' } },
            required: ['lineId', 'qty'],
            additionalProperties: false,
          },
          description: 'Lines from get_restock_order (`id`) and how many units came in.',
        },
        note: { type: 'string', description: 'A note kept with this receipt.' },
        syncMarketplaces: { type: 'boolean', description: 'Push the new quantities to the marketplaces. Default true.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderId', 'lines'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { orderId, idempotencyKey, ...body } = args as Record<string, unknown> & { orderId: string; idempotencyKey?: string };
      return apiPost(`/v1/restock-orders/${enc(orderId)}/receive`, body, idempotencyKey);
    },
  },
  {
    name: 'pay_restock_order_with_funding',
    description:
      'Pay a restock purchase order\'s total with a Crossly Funding draw. Get the terms first with the funding draw ' +
      'quote for `totalCents`, show the seller the APR, interest and due date, and only draw when they agree; pass ' +
      'that APR as `acceptedAprBps`. A supplier without a Crossly account needs `invoiceRef` (or `invoiceUrl`). The ' +
      'draw may wait for an approver on the team (`draw.stage` = requested). One draw per order.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'UUID of the order.' },
        acceptedAprBps: { type: 'number', description: 'The APR in basis points from the quote the seller agreed to.' },
        invoiceRef: { type: 'string', description: 'The supplier invoice reference.' },
        invoiceUrl: { type: 'string', description: 'A link to the supplier invoice.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderId', 'acceptedAprBps'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { orderId, idempotencyKey, ...body } = args as Record<string, unknown> & { orderId: string; idempotencyKey?: string };
      return apiPost(`/v1/restock-orders/${enc(orderId)}/pay-with-funding`, body, idempotencyKey);
    },
  },
];
