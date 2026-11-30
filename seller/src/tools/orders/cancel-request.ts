import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/** A buyer asking to cancel an order: list, read and answer (/v1/orders/:id/cancel-request*). */
export const orderCancelRequests: ToolDef[] = [
  {
    name: 'list_cancel_requests',
    operation: 'listOrderCancelRequests',
    description:
      'Buyer cancel requests still waiting on the seller, newest first. Each row: orderId, platform, state "open", ' +
      'requestedAt, respondBy (the deadline to answer; eBay decides an unanswered request on its own after three ' +
      'days), the buyer reason, title, buyer, refund {amount, currency} when known, and approveOnPlatform (Crossly ' +
      'can cancel it on the marketplace itself). Use it to tell the seller what needs an answer, soonest deadline first.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/orders/cancel-requests'),
  },
  {
    name: 'get_cancel_request',
    operation: 'getOrderCancelRequest',
    description:
      "The buyer's cancel request on one order, or data: null when the buyer has not asked. state is open (waiting " +
      'on the seller), approved, declined (with response {decision, reason, at, onPlatform}) or closed (the order ' +
      'shipped or was cancelled before anyone answered).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Crossly order UUID (from list_orders).' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/orders/${encodeURIComponent(args.id as string)}/cancel-request`),
  },
  {
    name: 'respond_cancel_request',
    operation: 'createOrderCancelRequestRespond',
    description:
      "Approve or decline the buyer's cancel request. Confirm with the user first: approve is DESTRUCTIVE. " +
      'approve cancels the order on the marketplace with the "buyer asked" reason and restocks; a Crossly-marketplace ' +
      'order refunds the buyer (needs the orders:refund scope too). Where Crossly cannot cancel on that marketplace ' +
      '(approveOnPlatform false) it fails not_supported_on_platform: tell the user to approve it on the marketplace, ' +
      'then call again with recordOnly: true. decline is recorded only: no marketplace lets Crossly send a decline ' +
      'yet, so relay `nextStep` (decline it on the marketplace before respondBy). Shipped orders fail already_shipped; ' +
      'a second answer fails cancel_request_answered.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Crossly order UUID (from list_orders).' },
        decision: {
          type: 'string',
          enum: ['approve', 'decline'],
          description: 'approve = cancel the order (and refund where Crossly can); decline = keep it (recorded only).',
        },
        reason: {
          type: 'string',
          description:
            'decline: already_shipped | shipping_today | buyer_agreed | custom_made | other, or your own words. ' +
            'approve: an optional note kept with the answer.',
        },
        recordOnly: {
          type: 'boolean',
          description: 'approve only: the seller already approved it on the marketplace; record it, send nothing.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'decision'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/cancel-request/respond`, body, idempotencyKey);
    },
  },
];
