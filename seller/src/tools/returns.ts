import { apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, PAGINATION_PROPS, ToolDef } from './types.js';

/** The 1718 return-record fields create_return and update_return share. */
const DEPTH_PROPS = {
  reasonCode: {
    type: ['string', 'null'],
    enum: ['not_as_described', 'wrong_size', 'changed_mind', 'damaged_in_transit', 'counterfeit_claim', 'other', null],
    description:
      'Why it came back, as a code the reports group by (the free-text reason stays as written). null clears it.',
  },
  restockingFeeCents: {
    type: ['integer', 'null'],
    minimum: 0,
    description:
      'CENTS the seller keeps from the refund (750 = $7.50). On create_return, omit it to take the store return ' +
      "policy's restocking fee; null = no fee. get_return_refund_quote shows what the refund comes to.",
  },
  refundOnReceipt: {
    type: 'boolean',
    description:
      "Refund the buyer through the order's marketplace, less the restocking fee, when the return label's tracking " +
      'shows it delivered to the seller, or when the return is marked inspected. Once only. Confirm with the user: ' +
      'it moves money.',
  },
};

export const returnsTools: ToolDef[] = [
  {
    name: 'list_returns',
    operation: 'listReturns',
    description:
      "List the seller's physical-return records. Each return tracks the inventory side of a return " +
      "(requested → in_transit → received → inspected → restocked OR damaged), parallel to refunds (which " +
      "track money). Use status='open' to see anything still in-flight, or status='closed' for terminal ones.",
    inputSchema: {
      type: 'object',
      properties: {
        ...PAGINATION_PROPS,
        status: {
          type: 'string',
          description:
            "Filter: 'open' (any in-flight), 'closed' (terminal), or an exact status: " +
            "'requested' | 'in_transit' | 'received' | 'inspected' | 'restocked' | 'damaged' | 'resold' | 'cancelled'.",
        },
        assignee: {
          type: 'string',
          description: "Work assignment: 'me', 'none' (unassigned), 'any' or a team member id (list_assignees).",
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/returns', {
        page: args.page,
        limit: args.limit,
        status: args.status,
        assignee: args.assignee,
      }),
  },
  {
    name: 'get_return',
    operation: 'getReturn',
    description:
      'Fetch one return record by UUID. Use this before update_return so you can show the seller the ' +
      "current status, reason, and which order it's tied to.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Return UUID from list_returns.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/returns/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'get_return_back_to_selling',
    operation: 'getReturnBackToSelling',
    description:
      'What an inspected or restocked return can do next ("Back to selling"). choices lists what applies now: ' +
      "'relist' (restockPrompt names the marketplaces it came off; republish with republish_restock_prompt), " +
      "'condition' (downgrades lists the conditions below the listing's current one; apply with the listing bulk " +
      "update), 'grade' (worth $100 or more: grading / the vault), 'rent' and 'wholesale'. Read-only.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Return UUID from list_returns.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/returns/${encodeURIComponent(args.id as string)}/back-to-selling`),
  },
  {
    name: 'create_return',
    operation: 'createReturn',
    description:
      'Open a return on an order. The order must belong to the authenticated seller. If another return on ' +
      'the same order is still in a non-terminal state, this rejects with 409 (open_return_exists). ' +
      'Refunds (money) are handled separately — call issue_refund if you also want to send money back. ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'Order UUID.' },
        reason: { type: 'string', maxLength: 2000, description: 'Free-text reason from the buyer.' },
        ...DEPTH_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/returns', body, idempotencyKey);
    },
  },
  {
    name: 'update_return',
    operation: 'updateReturn',
    description:
      "Edit a return record (from list_returns): set its status ('requested' / 'in_transit' / 'received' / " +
      "'inspected' / 'restocked' / 'damaged' / 'resold' / 'cancelled'), its reason, reasonCode, notes, " +
      'restockingFeeCents, refundOnReceipt or restock target. Only the fields sent change; receivedAt / inspectedAt / ' +
      "restockedAt are stamped on the first move into that status. The first move to 'restocked' with a " +
      "restockedToInventoryItemId adds the order's quantity back to that item's available stock (and fires the " +
      "restock automations). If refundOnReceipt is on, the first move to 'inspected' or 'restocked' refunds the " +
      "buyer through the order's marketplace, once, less the restocking fee (receiptRefund in the reply): that " +
      'moves money. Otherwise it moves no money (issue_refund refunds). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Return UUID.' },
        status: {
          type: 'string',
          enum: [
            'requested',
            'in_transit',
            'received',
            'inspected',
            'restocked',
            'damaged',
            'resold',
            'cancelled',
          ],
          description:
            'Next state in the physical-return workflow. OPEN (non-terminal, and each one blocks a second ' +
            "return being opened on the same order): 'requested' — the return has been agreed but nothing has " +
            "shipped back yet, which is where create_return always starts; 'in_transit' — the buyer has sent it " +
            "back; 'received' — the parcel arrived (stamps receivedAt); 'inspected' — you have assessed its " +
            "condition (stamps inspectedAt). CLOSED (terminal): 'restocked' — saleable and returned to stock " +
            '(stamps restockedAt, and with restockedToInventoryItemId adds the linked ORDER\'s quantity back to ' +
            "quantityAvailable, not a hard-coded 1); 'damaged' — came back unsaleable, written off; 'resold' — " +
            "disposed of outside normal stock rather than restocked; 'cancelled' — the return never happened " +
            '(buyer kept the item / claim withdrawn). Timestamps are stamped only on the FIRST transition into ' +
            'a state and re-sending the current status is a no-op. Omit to edit only reason/notes/restock target. ' +
            "The first move to 'inspected' or 'restocked' refunds the buyer when refundOnReceipt is on; otherwise no money moves " +
            '(issue_refund refunds).',
        },
        reason: {
          type: 'string',
          maxLength: 2000,
          description:
            'Why the item is coming back, in the buyer\'s or the seller\'s own words — free text up to 2000 ' +
            'characters, NOT an enum, and never interpreted by the server. Overwrites whatever create_return ' +
            'stored. Omit to leave the existing reason alone.',
        },
        notes: {
          type: 'string',
          maxLength: 4000,
          description:
            'Internal seller-only working notes on this return (inspection findings, packaging condition, ' +
            'whether to reship or write off). Free text up to 4000 characters, never shown to the buyer and ' +
            'never sent to the marketplace. Overwrites the previous notes rather than appending.',
        },
        restockedToInventoryItemId: {
          type: 'string',
          description:
            "Inventory item to restock into. On the first move to status=restocked, that item's available stock " +
            "grows by the order's quantity.",
        },
        ...DEPTH_PROPS,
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
      return apiPatch(`/v1/returns/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'get_return_refund_quote',
    description:
      'What a refund on a return record would send back, in CENTS: what is left on the order (capCents less ' +
      'refundedCents) less the restocking fee (refundCents), and the fee the store return policy would set ' +
      '(policy.percent, policy.cents). Read-only.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Return UUID from list_returns.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/returns/${encodeURIComponent(args.id as string)}/refund-quote`),
  },
  {
    name: 'buy_return_label',
    description:
      "Buy a prepaid return label for a return record on an order from any marketplace: from the buyer's address on " +
      "the order to the store's return address, paid from the seller's shipping wallet. Returns shareUrl, the link " +
      'the buyer prints; sendToBuyer=true also posts it to the buyer through the order messages. Confirm with the ' +
      'user first: the label costs the seller. Safe to repeat (a return that has its label returns it).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Return UUID from list_returns.' },
        sendToBuyer: { type: 'boolean', description: 'Also send the label link to the buyer.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/returns/${encodeURIComponent(id)}/label`, body, idempotencyKey);
    },
  },
  {
    name: 'send_return_label',
    description:
      "Send a return record's label link to the buyer through the order messages (buy_return_label first). " +
      'Marketplaces that cannot be messaged from an order answer unsupported_platform: share the link instead.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Return UUID.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as { id: string; idempotencyKey?: string };
      return apiPost(`/v1/returns/${encodeURIComponent(id)}/label/send`, {}, idempotencyKey);
    },
  },
  {
    name: 'list_return_requests',
    operation: 'listReturns',
    description:
      'List the OPEN return requests buyers made on the Crossly marketplace (newest first): the reason (snad, damaged, ' +
      'wrong_item, counterfeit, other), the buyer note and photos, whether the seller can still act (actionable) and by ' +
      'when (respondBy). Answer each with accept_return_request or decline_return_request.',
    inputSchema: {
      type: 'object',
      properties: { ...PAGINATION_PROPS },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/returns', { ...args, source: 'request' }),
  },
  {
    name: 'accept_return_request',
    operation: 'createReturnAccept',
    description:
      'Accept a Crossly-marketplace return request: buys a prepaid return label to the seller\'s return address (the ' +
      'buyer has 14 days to ship) and opens a linked return record. Optionally refund now with refund: { amount? } ' +
      '(needs orders:refund; omit amount for everything left) — otherwise the rest is refunded automatically when the ' +
      'return is delivered. Confirm with the user first: the label costs the seller. Safe to repeat. Crossposted ' +
      'marketplaces answer not_supported_on_platform.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Return request id from list_return_requests.' },
        refund: {
          type: 'object',
          description: 'Optional: refund now as well.',
          properties: {
            amount: { type: 'number', description: 'DOLLARS to refund now (12.5 = $12.50). Omit for everything left.' },
            reason: { type: 'string', description: 'Refund reason, max 500 chars.' },
          },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/returns/${encodeURIComponent(id)}/accept`, body, idempotencyKey);
    },
  },
  {
    name: 'decline_return_request',
    operation: 'createReturnDecline',
    description:
      'Decline a Crossly-marketplace return request with a reason the buyer will read. It does NOT close the request: ' +
      'the buyer can reply or ask Crossly to decide (buyer protection). Not possible once the return label is issued.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Return request id from list_return_requests.' },
        reason: { type: 'string', minLength: 8, maxLength: 2000, description: 'Why, in words the buyer will see (8-2000 chars).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/returns/${encodeURIComponent(id)}/decline`, body, idempotencyKey);
    },
  },
];
