import { apiGet, apiPatch, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';
import { SHIPPING_ADD_ON_PROPS } from './shipping-add-ons.js';

/** Single-order verbs: patch, dispute, rates/labels, history import. */
export const orderFulfillment: ToolDef[] = [
  {
    name: 'order_update',
    operation: 'updateOrder',
    description:
      // Advertised "cancelled/returned" for a long time. Neither is in
      // OrderStatusEnum (routes/orders.ts) — the route 400s on both — so an
      // agent reading this description would pick a value it had just been
      // told was supported and get a validation error it could not explain.
      // The list below is that enum, verbatim.
      'Update one order: its fulfillment status, the private seller note, or the tracking number. A change to ' +
      "shipped, delivered, completed, disputed or refunded fires the seller's matching webhook and automation " +
      'triggers. A tracking number marks the order shipped and is also sent to the marketplace the order came from, ' +
      'so the buyer sees it there. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId. Must " +
            'be a real UUID or the call fails with invalid_order_id; a soft-deleted order reads as 404.',
        },
        status: {
          type: 'string',
          // Mirrors OrderStatusEnum. Stated as an enum as well as in prose so
          // a wrong value is impossible to construct, not merely documented.
          enum: [
            'needs_fulfillment',
            'label_purchased',
            'shipped',
            'in_transit',
            'delivered',
            'completed',
            'disputed',
            'refunded',
          ],
          description:
            'New fulfillment status. This endpoint accepts exactly: "needs_fulfillment" (in the ship ' +
            'queue — the state a new sale lands in), "label_purchased" (label bought, parcel not handed ' +
            'over yet), "shipped" (stamps shippedAt, moves the item out of Reserved, and tells the ' +
            'marketplace when the order has a platformOrderId), "in_transit", "delivered" (stamps ' +
            'deliveredAt), "completed" (closed out), "disputed", "refunded" (also stamps the linked sale ' +
            'row so it stops counting as revenue). Any other value is rejected. Omit to leave status alone.',
        },
        notes: {
          type: 'string',
          description:
            'Internal seller note, max 2000 chars. REPLACES the existing note — it is not appended. ' +
            'Private: never shown to the buyer or sent to the marketplace.',
        },
        trackingNumber: {
          type: 'string',
          description:
            'Carrier tracking number, max 100 chars. Supplying it IMPLIES status=shipped even if status ' +
            'is omitted, and dispatches a platform-side submit-tracking job when the order has a ' +
            'platformOrderId.',
        },
        labelCost: {
          type: 'number',
          description:
            'What the seller paid for postage they bought themselves, in dollars. With trackingNumber it is ' +
            'that parcel’s cost; alone, it sets the cost on the order’s existing tracking. Counted against ' +
            'the sale’s net profit.',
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
      return apiPatch(`/v1/orders/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'order_dispute',
    operation: 'createOrderDispute',
    description:
      'Flag a single order as disputed with a reason and optional platformCaseId. Sets isDisputed=true, status=disputed, ' +
      'and pushes an ORDER_STATUS_UPDATE. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId. " +
            'Must be a real UUID or the call fails with invalid_order_id.',
        },
        reason: {
          type: 'string',
          description:
            'Why the order is disputed — free text, 1-1000 chars (e.g. "buyer opened an item-not-as-' +
            'described case"). Stored on the order and fires the order.disputed trigger.',
        },
        platformCaseId: {
          type: 'string',
          description:
            "The MARKETPLACE's own case/claim identifier (eBay case id, PayPal dispute id, Etsy case " +
            'number), max 200 chars — a different id space from both the Crossly order UUID and ' +
            'platformOrderId. Omit when the dispute was not raised through a platform case.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/dispute`, body, idempotencyKey);
    },
  },
  {
    name: 'order_rates',
    operation: 'createOrderRate',
    description:
      "Crossly Shipping rate quote (discounted carrier rates) for an order. Provide weightOz and (length/width/height in inches), or a presetId. The seller's " +
      'default ship-from address is used. Returns an array of available rates with carrier/service/price. Optional ' +
      'insurance / signature / customs are priced into every rate (get_order_shipping_protection has the starting ' +
      'values; omitted = the store rules). Pass an ' +
      'idempotencyKey on retries (rate fetches are cheap but rate-limited).',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId. The " +
            "buyer's address on that order is the ship-to.",
        },
        weightOz: {
          type: 'number',
          description:
            'Total packed weight in OUNCES — not pounds, not grams. Greater than 0 and at most 1120 ' +
            '(~70 lb). Required: every quoted rate is priced off it.',
        },
        lengthIn: {
          type: 'number',
          description:
            'Parcel length in INCHES, greater than 0 and at most 108. Omit all three dimensions and ' +
            'Crossly auto-picks the parcel it thinks the item ships in (smallest saved box that fits, ' +
            "else the item's own dimensions).",
        },
        widthIn: {
          type: 'number',
          description:
            'Parcel width in INCHES, greater than 0 and at most 108. See lengthIn for the omit-all behaviour.',
        },
        heightIn: {
          type: 'number',
          description:
            'Parcel height in INCHES, greater than 0 and at most 108. See lengthIn for the omit-all behaviour.',
        },
        presetId: {
          type: 'string',
          description:
            "UUID of one of the seller's saved package presets to source dimensions from. Must belong " +
            'to this seller or the call 404s with preset_not_found. Any dimension passed explicitly ' +
            'wins over the preset; the preset only fills the blanks.',
        },
        ...SHIPPING_ADD_ON_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'weightOz'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/rates`, body, idempotencyKey);
    },
  },
  {
    name: 'order_label',
    operation: 'createOrderLabel',
    description:
      'Purchase a Crossly Shipping label using a rateId returned by order_rates. CHARGES the seller — confirm before ' +
      'calling. Once the label is bought we automatically push the tracking number to the originating platform. Pass an ' +
      'idempotencyKey to make retries safe. An order that already has a label is refused with label_exists (the existing ' +
      'label attached); only pass allowSecondLabel: true after the seller confirms they want to pay for a SECOND label.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId. Must " +
            'be the SAME order the rate was quoted for.',
        },
        rateId: {
          type: 'string',
          description:
            "The `id` of the chosen entry in the order_rates response (the carrier's rate object id, " +
            'e.g. "rate_..."), NOT a carrier or service name. Buying it charges the seller\'s prepaid ' +
            "shipping wallet the rate's price in DOLLARS plus a 5% markup; too small a balance comes " +
            'back as an error carrying requiredCents and balanceCents, which are CENTS.',
        },
        labelSize: { type: 'string', enum: ['4x6', 'letter'], description: '4x6 thermal (default) or letter (8.5x11).' },
        allowSecondLabel: {
          type: 'boolean',
          description:
            'Buy a second label on an order that already has one (a second charge and tracking number). Default false: ' +
            'the call is refused with label_exists instead. Set it only after the seller explicitly confirms.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'rateId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/label`, body, idempotencyKey);
    },
  },
  {
    name: 'order_void_label',
    operation: 'createOrderLabelVoid',
    description:
      "Void an order's unused Crossly Shipping label (bought with order_label) and refund it: the whole charge, markup " +
      'included, is owed back to the shipping wallet and the order returns to needs_fulfillment. The refund is held as ' +
      'pending first (refundPendingCents; refundedCents is 0) and credited to the wallet later — tell the seller it is ' +
      'pending, not spendable yet. Confirm with the seller first — ' +
      'the label stops working. Refused with label_already_scanned once the carrier has scanned the parcel (or the order ' +
      'is marked shipped), void_window_passed after 30 days, no_label when the order has no Crossly label, and ' +
      "label_void_failed when the carrier refuses (the label then stays valid). The response's tracking.outcome says what " +
      'happens to tracking already sent to the marketplace: not_submitted, removal_queued, replace_on_next_label (the next ' +
      'order_label overwrites it), or update_manually — tell the seller to update it on that marketplace and give them ' +
      'tracking.platformOrderUrl. Safe to repeat: a second call returns alreadyVoided: true and refunds nothing again.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId.",
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/label/void`, {}, idempotencyKey);
    },
  },
  {
    name: 'order_correct_tracking',
    operation: 'createOrderCorrectTracking',
    description:
      "Correct a wrong tracking number on an order whose tracking was already sent to the marketplace: Crossly's order " +
      'takes the new number at once and the marketplace is updated where it can change tracking it already holds ' +
      '(correction: replace, or remove_then_submit; submit when the marketplace held none). Refused with ' +
      'validation_error when the marketplace cannot change it (tell the seller to update it there), the order has no ' +
      'tracking yet (use order_update with trackingNumber), the tracking came with a label (use order_void_label), or ' +
      'the order is closed or delivered; conflict while the previous tracking update is still reaching the marketplace.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId.",
        },
        trackingNumber: { type: 'string', description: 'The correct tracking number (1-100 characters).' },
        carrier: {
          type: 'string',
          description: "Carrier of the correct number (e.g. USPS, UPS). Omit to keep the order's current carrier.",
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'trackingNumber'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/correct-tracking`, body, idempotencyKey);
    },
  },
  {
    name: 'order_pull_platform_label',
    operation: 'createOrderPullPlatformLabel',
    description:
      'Fetch a pre-paid label from cookie-platforms that ship one with the order (Poshmark, Mercari). Stores the URL on the ' +
      'order row + pushes an ORDER_STATUS_UPDATE. Refuses with 400/platform_does_not_provide_label for platforms without ' +
      'pre-paid labels — use order_rates + order_label instead.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            "Crossly order UUID from list_orders — OUR id, not the marketplace's platformOrderId. The " +
            'order must already carry a platformOrderId (400 missing_platform_order_id otherwise), ' +
            'since that is what the marketplace is asked for the label with.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/pull-platform-label`, {}, idempotencyKey);
    },
  },
  {
    name: 'import_order_history',
    operation: 'createOrderImport',
    description:
      "Manually (re-)pull a connected platform's order history for a day-window. Independent of the " +
      'one-time post-connect backfill (set_history_import_window) — safe to call repeatedly, since ' +
      'sale detection dedupes on (platform, platformOrderId, userId): re-importing an already-known ' +
      'order is a no-op, only genuinely new or previously-out-of-window ones land. days: null = All ' +
      'time (no limit), a positive integer = days back. No zero/"None" — this call always means "go ' +
      'get me something". Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          description:
            'Marketplace slug to re-pull, e.g. "ebay", "etsy", "poshmark", "mercari" — one per call, and ' +
            'it must be a platform this seller has actually connected.',
        },
        days: {
          type: ['integer', 'null'],
          description:
            'How far back to reach, in DAYS: a positive integer up to 3650 (10 years), or null for all ' +
            'time. Required and has no zero/"none" — this call always means "go get me something". ' +
            'Anything already known dedupes on (platform, platformOrderId, userId), so a repeat is a no-op.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform', 'days'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/orders/import', body, idempotencyKey);
    },
  },
  {
    name: 'get_pick_list',
    operation: 'getOrderPickList',
    description:
      'The pick list for a batch of orders: every item to pull, grouped by the storage bin of each item in shelf order ' +
      '("No bin" last), each line with order number, platform, title, SKU, quantity and buyer handle. Pass orderIds, ' +
      'or leave it out for every order still to ship. orders:read.',
    inputSchema: {
      type: 'object',
      properties: {
        orderIds: { type: 'array', items: { type: 'string' }, maxItems: 500, description: 'Order UUIDs. Omit for every open order.' },
        storefrontId: { type: 'string', description: 'One Crossly store (its storefront UUID). Omit for every store.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const ids = Array.isArray(args.orderIds) ? (args.orderIds as string[]) : [];
      return apiGet('/v1/orders/pick-list', {
        ...(ids.length ? { orderIds: ids.join(',') } : {}),
        ...(typeof args.storefrontId === 'string' ? { storefrontId: args.storefrontId } : {}),
      });
    },
  },
  {
    name: 'verify_pack_scan',
    operation: 'createOrderPackScan',
    description:
      'Pack mode: check a scanned code against the order being packed: the item SKU, its custom label, its Crossly ' +
      'item id, or one unit: its serial / IMEI or its product passport code (or the passport QR URL). A matching unit ' +
      'is attached to the order (status sold) and returned as unit { unitId, serial, passportCode, unitsPacked }. ' +
      'ok true = the right item (matchedBy sku | custom_label | item_id | serial | passport, expectedQuantity); ' +
      'ok false = a blocking refusal, reason wrong_item | no_item | unit_unavailable (on another order or not ' +
      'available) | order_complete, with the expected item. Logs order.pack_verified / order.pack_mismatch. orders:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Order UUID.' },
        code: { type: 'string', description: 'What was scanned or typed: a SKU, serial, passport code or passport URL.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'code'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/orders/${encodeURIComponent(String(args.id))}/pack-scan`, { code: args.code }, args.idempotencyKey as string | undefined),
  },
  {
    name: 'print_order_label',
    operation: 'createOrderLabelPrint',
    description:
      'Send an order label to the print agent (the Crossly desktop agent with a label printer). Prints once per ' +
      'parcel: a repeat comes back mode skipped (already_printed) unless reprint is true. No agent or offline: mode pdf ' +
      'with a 10-minute link to print by hand. Confirm before a reprint. orders:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Order UUID.' },
        parcelId: { type: 'string', description: 'One parcel of a multi-parcel order (from get_order_shipments). Default: the first.' },
        size: { type: 'string', enum: ['4x6', 'letter', 'a4'], description: 'Paper. Default 4x6 thermal.' },
        agentId: { type: 'string', description: 'Which machine, when there is more than one.' },
        printerName: { type: 'string', description: 'Which printer on it. Default: the machine default printer.' },
        copies: { type: 'integer', minimum: 1, maximum: 10, description: 'How many copies of the label to print, 1-10.' },
        reprint: { type: 'boolean', description: 'Print again even though this parcel already printed.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as { id: string; idempotencyKey?: string } & Record<string, unknown>;
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/label/print`, body, idempotencyKey);
    },
  },
  {
    name: 'read_scale',
    operation: 'getDeviceScale',
    description:
      'Read the USB postal scale on a machine running the Crossly agent: weightOz in ounces and stable (false = still ' +
      'settling, read again before using it), or ok false with reason no_agent / not_capable / offline / failed / timeout. orders:read.',
    inputSchema: {
      type: 'object',
      properties: { agentId: { type: 'string', description: 'Which machine, when more than one has a scale.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/devices/scale', args.agentId ? { agentId: args.agentId } : {}),
  },
  {
    name: 'get_print_queue',
    description:
      'The labels waiting to print: orders whose label is ready (or a marketplace prepaid label can be pulled: canPull) ' +
      'and has not gone to the print agent, newest first, up to 100, plus the agent (online, printerName, media; null ' +
      'when none is paired). orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/orders/print-queue'),
  },
  {
    name: 'print_order_queue',
    description:
      'Print the waiting labels on the print agent, one parcel at a time and once each (the whole queue up to 50, or ' +
      'orderIds). Per-order status: printed | already_printed | no_label | pull_failed | no_agent | failed. With no ' +
      'agent online it stops at once and queues nothing (a label printing hours later is worse than none). Confirm ' +
      'before reprint. orders:write.',
    inputSchema: {
      type: 'object',
      properties: {
        orderIds: { type: 'array', items: { type: 'string' }, maxItems: 50, description: 'Order UUIDs. Default: the whole queue (up to 50).' },
        reprint: { type: 'boolean', description: 'Print again even though a parcel already printed.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as { idempotencyKey?: string } & Record<string, unknown>;
      return apiPost('/v1/orders/print-queue/print', body, idempotencyKey);
    },
  },
];
