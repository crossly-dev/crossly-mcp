import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/** Per-order actions that reach out to the marketplace: cancel, message, tracking, refund. */
export const orderActions: ToolDef[] = [
  {
    name: 'cancel_order',
    operation: 'createOrderCancel',
    description:
      'Cancel an order before it ships. DESTRUCTIVE and usually irreversible — confirm with the user first, and call ' +
      'check_cancel_eligibility to pick a valid reason. ' +
      'Crossly-marketplace orders: the buyer is REFUNDED first (needs the orders:refund scope too) and the stock restocked; ' +
      'if the refund fails nothing is cancelled. Crossposted orders: sent to the marketplace where Crossly has a cancel ' +
      'wire; otherwise the call fails not_supported_on_platform — tell the user to cancel on the marketplace, then call ' +
      'again with recordOnly: true to record it. Shipped orders fail already_shipped (refund instead). ' +
      'Read `platformCancel`: "sent", "queued" (async job), "recorded_only", "no_platform_order_id", "already_cancelled"; ' +
      'a marketplace refusal is a platform_cancel_failed error carrying its message verbatim.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Order UUID from list_orders.' },
        reason: {
          type: 'string',
          description:
            'Marketplace reason code, e.g. eBay OUT_OF_STOCK_OR_CANNOT_FULFILL / BUYER_ASKED_CANCEL / ' +
            'ADDRESS_ISSUES. Take it from check_cancel_eligibility rather than guessing.',
        },
        recordOnly: {
          type: 'boolean',
          description:
            'True when the order is already cancelled on the marketplace itself: record it in Crossly, send nothing.',
        },
        idempotencyKey: { type: 'string', description: 'Optional; prevents a double cancel on retry.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown>;
      return apiPost(
        `/v1/orders/${encodeURIComponent(id as string)}/cancel`,
        body,
        idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'message_buyer',
    operation: 'createOrderMessage',
    description:
      "Send a message to an order's buyer on the marketplace. eBay only — every other platform can only reply " +
      'inside a thread the buyer started, so use the inbox tools there. The message is also saved to the Crossly ' +
      "inbox on the same thread the buyer's reply will land on. Fails with buyer_username_pending if the buyer " +
      "handle hasn't arrived yet (it lands moments after the sale)." +
      " Calls POST /api/v1/orders/{id}/message; reference: https://crossly.net/docs/ref-orders.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Order UUID from list_orders.' },
        body: { type: 'string', description: 'Message text, max 2000 chars.' },
        subject: { type: 'string', description: 'Optional subject; defaults to the order id.' },
        idempotencyKey: { type: 'string', description: 'Optional; prevents a duplicate send on retry.' },
      },
      required: ['id', 'body'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown>;
      return apiPost(
        `/v1/orders/${encodeURIComponent(id as string)}/message`,
        body,
        idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'submit_tracking',
    operation: 'createOrderTracking',
    description:
      'Mark an order shipped by submitting a tracking number + carrier to the originating marketplace. ' +
      'Dispatches an async platform job (eBay Fulfillment API for eBay, extension job for cookie platforms, etc.). ' +
      'Carrier must be a slug the platform recognises ("usps", "ups", "fedex", "dhl"). ' +
      'ALWAYS pass an idempotencyKey on retries — duplicate submissions can confuse buyers.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId. " +
            'The route looks the platform order id up itself before dispatching.',
        },
        trackingNumber: { type: 'string', description: 'Carrier tracking number exactly as the carrier issued it.' },
        carrier: {
          type: 'string',
          description: 'Carrier slug, e.g. "usps", "ups", "fedex", "dhl". The dispatcher maps to per-platform codes.',
        },
        labelCost: {
          type: 'number',
          description:
            'Optional. What the seller paid for this postage, in dollars (e.g. 4.85) — for a label bought outside ' +
            'Crossly. Recorded on the parcel and counted against the sale’s net profit.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'trackingNumber', 'carrier'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/tracking`, body, idempotencyKey);
    },
  },
  {
    name: 'issue_refund',
    operation: 'createOrderRefund',
    description:
      "DEPRECATED — prefer refund_order (same rules: refunds once per request, never past the order). Refund an order via the originating marketplace's API. Full refund if amount is omitted; partial otherwise. " +
      "Some platforms require a reason string. Returns the platform's refund response (or a refund_failed error). " +
      'IRREVERSIBLE on most platforms — confirm with the user before calling. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId.",
        },
        amount: {
          type: 'number',
          description:
            'Partial refund amount in DOLLARS, not cents — 12.5 means $12.50, matching the decimal ' +
            'dollars the linked sale row stores (order money lives on `sales`). Must be > 0 and is ' +
            'written back as the refunded amount. Omit for a FULL refund.',
          exclusiveMinimum: 0,
        },
        reason: {
          type: 'string',
          maxLength: 500,
          description:
            'Free-text reason, max 500 chars. Some platforms require one (eBay) and map it onto their own ' +
            'reason enum; it is also stored on the order as refundReason.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/refund`, body, idempotencyKey);
    },
  },
  {
    name: 'refund_order',
    operation: 'createOrderRefundById',
    description:
      "Refund an order in full or in part (scope orders:refund). Crossly-marketplace orders refund the buyer's card; " +
      'crossposted orders refund through the marketplace, or fail not_supported_on_platform (refund there instead). ' +
      'MOVES MONEY and is irreversible — confirm the amount with the user first. Never refunds past what the buyer paid ' +
      '(refund_exceeds_remaining says how much is left). The same request twice refunds once: pass an idempotencyKey ' +
      'derived from the refund you mean (e.g. "refund-<orderId>-damaged"); two deliberate identical partials need two ' +
      'keys. A partial refund keeps the order in the to-ship queue. Fires order.refunded.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId.",
        },
        amount: {
          type: 'number',
          exclusiveMinimum: 0,
          description:
            'Refund amount in DOLLARS, not cents (12.5 = $12.50). Omit for everything left on the order, or to price lineItems.',
        },
        reason: {
          type: 'string',
          maxLength: 500,
          description:
            'Why — required; stored on the refund and sent to the marketplace. When get_order_refund_options lists reasons, it must be one of those keys.',
        },
        comment: {
          type: 'string',
          maxLength: 1000,
          description:
            'Optional note sent with the refund, on platforms whose refund takes one (get_order_refund_options.comment).',
        },
        lineItems: {
          type: 'array',
          description:
            'Optional: which units are refunded. An order is one line, so name its quantity; without amount each unit refunds at the unit price.',
          items: {
            type: 'object',
            properties: {
              orderId: { type: 'string', description: "This order's UUID (optional)." },
              quantity: { type: 'integer', minimum: 1, description: 'Units refunded.' },
              amount: { type: 'number', description: 'Optional DOLLARS for this line, instead of the unit price.' },
            },
            required: ['quantity'],
          },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/refunds`, body, idempotencyKey);
    },
  },
  {
    name: 'get_order_refund_options',
    operation: 'getOrderRefundOption',
    description:
      "What a refund on this order may be, from its platform's declared capability: supported, full and/or partial, partialCap (total = up to what the buyer paid, item = up to the item price only), beforeShipment, the platform's own reason keys (when listed, refund_order's reason must be one of them), whether a comment is sent, cancelsSale (the refund cancels the sale, full only: Mercari), untilCompleted/windowClosed (no refund once the order completes) and a one-line note. Call before refund_order on a crossposted order.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Crossly order UUID from list_orders.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/orders/${encodeURIComponent(args.id as string)}/refund-options`),
  },
  {
    name: 'list_order_refunds',
    operation: 'listOrderRefunds',
    description:
      'Every refund requested on an order through refund_order or a cancel, newest first: amount (DOLLARS), status pending | reconciling | succeeded | failed | unverified (resolve with resolve_order_refund), the marketplace refund id.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Crossly order UUID from list_orders.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/orders/${encodeURIComponent(args.id as string)}/refunds`),
  },
  {
    name: 'resolve_order_refund',
    operation: 'createOrderRefundResolve',
    description:
      'Settle a refund whose status is "unverified" (Crossly could not confirm with the marketplace whether it went through, ' +
      'after the request was interrupted). Ask the user to check the order on the marketplace first, then pass what they ' +
      'saw: succeeded (with the amount actually refunded) or failed (nothing moved; refund_order with the same key can try again). ' +
      'Crossly-marketplace refunds are confirmed by support (ops_review).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Crossly order UUID from list_orders.' },
        refundId: { type: 'string', description: 'Refund UUID from list_order_refunds.' },
        outcome: { type: 'string', enum: ['succeeded', 'failed'], description: 'What the marketplace shows.' },
        amount: { type: 'number', description: 'Optional DOLLARS actually refunded, when not the requested amount.' },
        platformRefundId: { type: 'string', description: "Optional: the marketplace's refund id." },
      },
      required: ['id', 'refundId', 'outcome'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, refundId, ...body } = args as Record<string, unknown> & { id: string; refundId: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/refunds/${encodeURIComponent(refundId)}/resolve`, body);
    },
  },
  {
    name: 'order_link_listing',
    operation: 'createOrderLinkListing',
    description:
      "Link an UNMATCHED sale to one of the seller's listings. An unmatched sale is an order whose listing is an " +
      "auto-created external-sale stub (the listing's platform row carries unmatchedSale) — the marketplace sold an " +
      "id Crossly did not hold, e.g. a Whatnot show selling a copy of the seller's listing. This re-points the sale + " +
      'order to the chosen listing, marks it sold quantity-aware (stock moves like a detected sale), archives the ' +
      'stub, and DELISTS the item from every other marketplace once no unit is left. Confirm the listing with the ' +
      'user first: it is the seller saying "this sale was that item". 409 when the order is already linked.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Crossly order UUID (from list_orders), not the marketplace order id.' },
        listingId: { type: 'string', description: "Crossly listing UUID of the seller's real listing that sold." },
        platformListingId: {
          type: 'string',
          description:
            "Optional: which of that listing's platform rows (its UUID) on the order's marketplace takes the sale, " +
            'when it has several. Omitted: the most recent one; when it has none the stub row moves under it.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'listingId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/link-listing`, body, idempotencyKey);
    },
  },
];
