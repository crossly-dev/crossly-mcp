import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * ORDER relay: an OAuth app that reported an order (item.sold) on a marketplace
 * only it can reach receives ORDER commands (submit_tracking, remove_tracking,
 * cancel_order, refund_order, message_buyer) on the listing-command queue and
 * reports what happened to the order. Contract: @crosslister/shared/app-managed-listings
 * + action-authority; guide docs/APP-MANAGED-LISTINGS.md "Orders".
 * Ack/fail use ack_listing_command / fail_listing_command (same queue).
 */
const AUTH = 'Needs an app (OAuth) token with scopes listings:manage and orders:manage; a seller PAT cannot do this. ';
const ORDER_TYPES = 'submit_tracking,remove_tracking,cancel_order,refund_order,message_buyer';

export const orderRelayTools: ToolDef[] = [
  {
    name: 'list_order_commands',
    operation: 'listListingCommands',
    description:
      'List the open ORDER commands Crossly has sent this app: add or remove tracking, cancel, refund or message the buyer on an order the app reported, on a marketplace only the app reaches. The poll fallback for the order.*_requested webhooks. ' +
      'Ack within 15 minutes; then complete within the type deadline (tracking 2 h, cancel 4 h, refund 24 h, message 1 h) or it expires and the seller is told. ' + AUTH,
    inputSchema: {
      type: 'object',
      properties: {
        state: { type: 'string', description: 'Filter by state (pending, acked, completed, failed, expired, cancelled); comma-separate several. Omit for open commands.' },
        type: { type: 'string', description: `Filter by order command type (${ORDER_TYPES}); comma-separate several. Omit for all order commands.` },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size.' },
        page: { type: 'integer', minimum: 1, description: '1-indexed page.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/listing-commands', { ...args, type: (args.type as string | undefined) ?? ORDER_TYPES }),
  },
  {
    name: 'complete_order_command',
    operation: 'createListingCommandComplete',
    description:
      'Report an ORDER command done on the marketplace. refund_order REQUIRES platformRefundId and amount (the order is marked refunded only then). ' +
      'cancel_order: Crossly cancels the order and releases stock only now. submit_tracking: send the number/carrier the marketplace holds. message_buyer: platformMessageId if known. ' + AUTH,
    inputSchema: {
      type: 'object',
      properties: {
        commandId: { type: 'string', description: 'The order command id.' },
        platformRefundId: { type: 'string', description: 'refund_order: the marketplace refund id (required).' },
        amount: { type: 'number', description: 'refund_order: the amount refunded, in dollars (required).' },
        trackingNumber: { type: 'string', description: 'submit_tracking: the tracking number now on the marketplace.' },
        carrier: { type: 'string', description: 'submit_tracking: the carrier.' },
        platformMessageId: { type: 'string', description: "message_buyer: the marketplace's id for the sent message." },
        ...IDEMPOTENCY_PROP,
      },
      required: ['commandId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { commandId, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`/v1/listing-commands/${encodeURIComponent(String(commandId))}/complete`, body, idempotencyKey);
    },
  },
  {
    name: 'send_order_events',
    operation: 'createOrderEvent',
    description:
      'Report up to 100 things that happened to orders this app reported: order.shipped {tracking}, order.cancelled {reason?}, order.refunded {platformRefundId, amount} or order.delivered, keyed by platform + platformOrderId (the ids sent on item.sold). ' +
      'Each completes the matching open order command, else records the fact. eventId is the idempotency key (a replay answers "duplicate"). One bad event never fails the rest. ' + AUTH,
    inputSchema: {
      type: 'object',
      properties: {
        events: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description: 'Order events: {type, eventId, platform, platformOrderId, occurredAt?, tracking?:{number, carrier?}, platformRefundId?, amount?, reason?}.',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['order.shipped', 'order.cancelled', 'order.refunded', 'order.delivered'], description: 'What happened to the order.' },
              eventId: { type: 'string', description: 'Idempotency key, unique per app.' },
              platform: { type: 'string', description: 'Platform id (e.g. "ebay").' },
              platformOrderId: { type: 'string', description: "The marketplace's order id." },
              occurredAt: { type: 'string', description: 'When it happened (ISO 8601).' },
              tracking: { type: 'object', description: 'order.shipped: {number, carrier?}.' },
              platformRefundId: { type: 'string', description: 'order.refunded: the marketplace refund id (required).' },
              amount: { type: 'number', description: 'order.refunded: dollars refunded (required).' },
              reason: { type: 'string', description: 'order.cancelled: why.' },
            },
            required: ['type', 'eventId', 'platform', 'platformOrderId'],
          },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['events'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/orders/events', { events: args.events }, args.idempotencyKey as string | undefined),
  },
];
