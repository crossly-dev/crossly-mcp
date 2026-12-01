import { apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

const ORDER_IDS = (max: number) => ({
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  maxItems: max,
  description: `Crossly order UUIDs from list_orders (OUR ids, not platformOrderIds), 1-${max} per call.`,
});

const post = (path: string) => (args: unknown) => {
  const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
  return apiPost(path, body, idempotencyKey);
};

/** Multi-select bar operations — every one takes a list of OUR order UUIDs. */
export const orderBulk: ToolDef[] = [
  {
    name: 'orders_bulk_delete',
    operation: 'createOrderBulkDelete',
    description:
      'Bulk soft- or hard-delete orders by id. Default behaviour sets deleted_at = now() so the cookie-sales poller will not ' +
      're-create them on its next tick; pass hardDelete=true to remove rows outright (rare — reserved for legitimate test data). ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        orderIds: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 500,
          description:
            "Crossly order UUIDs from list_orders — OUR ids, not the marketplaces' platformOrderIds. " +
            '1-500 per call (the server rejects more). Ids the caller does not own are ignored; the ' +
            'response reports how many rows were actually affected.',
        },
        hardDelete: { type: 'boolean', default: false, description: 'true = DELETE row; false = soft delete (default).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/orders/bulk-delete', body, idempotencyKey);
    },
  },
  {
    name: 'orders_bulk_mark_shipped',
    operation: 'createOrderBulkMarkShipped',
    description:
      'Bulk-flip a selection of orders to status=shipped. Does NOT call any platform API — use submit_tracking per order for ' +
      'platform-side shipping. Optionally stamps tracking/carrier on each row. Fires order.shipped automation triggers and ' +
      'pushes a WebSocket update. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        orderIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Crossly order UUIDs from list_orders (OUR ids, not platformOrderIds), 1-500 per call. ' +
            'Already-closed orders are skipped by the shared bulk-mark-shipped guard rather than flipped.',
        },
        trackingNumber: {
          type: 'string',
          description:
            'Optional shared tracking number stamped on EVERY selected row, max 100 chars. Only ' +
            'meaningful when the whole selection really shipped in one parcel — otherwise leave it out ' +
            'and use submit_tracking per order.',
        },
        carrier: {
          type: 'string',
          description: 'Optional shared carrier slug ("usps", "ups", "fedex", "dhl"), max 40 chars, stamped on every selected row.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/orders/bulk-mark-shipped', body, idempotencyKey);
    },
  },
  {
    name: 'orders_bulk_mark_disputed',
    operation: 'createOrderBulkMarkDisputed',
    description:
      'Bulk flag orders as disputed with a shared reason. Sets isDisputed=true, status=disputed, and stores the reason. Does ' +
      'NOT open a case on the marketplace — use the platform UI for that. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        orderIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Crossly order UUIDs from list_orders (OUR ids, not platformOrderIds), 1-500 per call.',
        },
        reason: {
          type: 'string',
          minLength: 1,
          maxLength: 1000,
          description:
            'Why these orders are disputed — free text, 1-1000 chars, stored as disputeReason on every ' +
            'selected row. Not a marketplace reason code, and never sent to the marketplace.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderIds', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/orders/bulk-mark-disputed', body, idempotencyKey);
    },
  },
  {
    name: 'orders_bulk_export',
    operation: 'createOrderBulkExport',
    description:
      'Export a selection of orders as CSV. Returns the CSV text body — caller should treat it as a string. Useful for ' +
      'accounting handoffs. Read-only (no idempotency needed but accepted for forward-compat).',
    inputSchema: {
      type: 'object',
      properties: {
        orderIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Crossly order UUIDs from list_orders (OUR ids, not platformOrderIds), 1-500 per call. ' +
            'Orders the caller does not own, and soft-deleted ones, are silently left out of the CSV. ' +
            'The money columns come off the linked sale row and are DOLLARS as decimal strings — Sale ' +
            'Price "45.99" is $45.99, likewise Platform Fee and Label Cost. Nothing in this CSV is cents.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/orders/bulk-export', body, idempotencyKey);
    },
  },
  {
    name: 'orders_bulk_packing_slips',
    operation: 'createOrderBulkPackingSlip',
    description:
      'Generate one bulk PDF containing packing slips for every order in the selection (one slip per page). Pass an ' +
      'idempotencyKey for cache-replay safety.',
    inputSchema: {
      type: 'object',
      properties: {
        orderIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Crossly order UUIDs from list_orders (OUR ids, not platformOrderIds). 1-50 per call — this ' +
            'endpoint caps at 50, lower than the other bulk order tools, so split a bigger selection.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/orders/bulk-packing-slips', body, idempotencyKey);
    },
  },
  ...orderBulkShippingDay(),
];

/** The shipping-day bulk verbs (POST /v1/orders/bulk-message, -mark-delivered, -mark-completed, -reprint-labels, -cancel). */
function orderBulkShippingDay(): ToolDef[] {
  return [
    {
      name: 'orders_bulk_message',
      description:
        "Message the buyers of several orders at once. Give ONE of body or templateId (a saved reply's id). {buyer}, {item}, " +
        "{price} and {tracking} in the text are filled per order; an order that cannot fill one is NOT sent and is reported. " +
        "Each order goes out on its marketplace's order channel, else into the conversation the buyer already started; an " +
        'order with neither comes back ok=false code=no_conversation. Returns per-order results. Pass an idempotencyKey on retries.' +
        ' Calls POST /api/v1/orders/bulk-message; reference: https://crossly.net/docs/ref-orders.',
      inputSchema: {
        type: 'object',
        properties: {
          orderIds: ORDER_IDS(100),
          body: { type: 'string', maxLength: 2000, description: 'The message text, max 2000 chars once filled in. Leave out when templateId is set.' },
          templateId: { type: 'string', description: 'A saved reply (canned response) UUID to send instead of body.' },
          subject: { type: 'string', maxLength: 80, description: 'Optional subject line (eBay Message Center shows it), max 80 chars.' },
          ...IDEMPOTENCY_PROP,
        },
        required: ['orderIds'],
        additionalProperties: false,
      },
      handler: post('/v1/orders/bulk-message'),
    },
    {
      name: 'orders_bulk_mark_delivered',
      description:
        'Mark shipped orders delivered, each exactly like a single status change (order.delivered fires once per order, the ' +
        'payout clock and stock move). Cancelled/refunded, already-delivered and never-shipped orders are skipped with the ' +
        'reason (local-pickup marketplaces excepted). Returns per-order results. Pass an idempotencyKey on retries.',
      inputSchema: {
        type: 'object',
        properties: { orderIds: ORDER_IDS(500), ...IDEMPOTENCY_PROP },
        required: ['orderIds'],
        additionalProperties: false,
      },
      handler: post('/v1/orders/bulk-mark-delivered'),
    },
    {
      name: 'orders_bulk_mark_completed',
      description:
        'Mark orders completed. Cancelled/refunded, already-completed and never-shipped orders are skipped with the reason ' +
        '(local-pickup marketplaces excepted). Returns per-order results. Pass an idempotencyKey on retries.',
      inputSchema: {
        type: 'object',
        properties: { orderIds: ORDER_IDS(500), ...IDEMPOTENCY_PROP },
        required: ['orderIds'],
        additionalProperties: false,
      },
      handler: post('/v1/orders/bulk-mark-completed'),
    },
    {
      name: 'orders_bulk_reprint_labels',
      description:
        "One PDF of the labels the selected orders ALREADY have, every page fitted to one paper size. Buys nothing (use " +
        'buy labels for that). Orders with no label are left out; the X-Labels-Skipped header counts them. 404 when none has one.',
      inputSchema: {
        type: 'object',
        properties: {
          orderIds: ORDER_IDS(100),
          size: { type: 'string', enum: ['4x6', 'letter', 'a4', 'native'], description: 'Paper: 4x6 thermal (default), letter, a4, or the label as stored.' },
          flip: { type: 'boolean', description: 'Turn every label a half turn (printers that feed upside down).' },
        },
        required: ['orderIds'],
        additionalProperties: false,
      },
      handler: post('/v1/orders/bulk-reprint-labels'),
    },
    {
      name: 'orders_bulk_cancel',
      description:
        'Cancel several orders in two steps. FIRST call without confirm: nothing is cancelled; the answer lists eligible ' +
        'orders (with the reason codes each marketplace accepts) and ineligible ones with why (shipped, closed, the ' +
        "marketplace refused). Show that to the user, THEN call again with confirm=true to cancel the eligible ones only. " +
        'Crossly-marketplace orders refund the buyer in full and need the orders:refund scope. Pass an idempotencyKey on the confirm call.',
      inputSchema: {
        type: 'object',
        properties: {
          orderIds: ORDER_IDS(100),
          reason: {
            type: 'string',
            maxLength: 80,
            description: "One marketplace cancel-reason code for every order (e.g. 'out_of_stock'); an order whose marketplace does not accept it is ineligible. Optional: each marketplace's default applies.",
          },
          refund: { type: 'boolean', default: true, description: 'Allow refunding Crossly-marketplace buyers in full; false makes those orders ineligible.' },
          confirm: { type: 'boolean', default: false, description: 'false (default) = check only; true = cancel the eligible orders.' },
          ...IDEMPOTENCY_PROP,
        },
        required: ['orderIds'],
        additionalProperties: false,
      },
      handler: post('/v1/orders/bulk-cancel'),
    },
  ];
}
