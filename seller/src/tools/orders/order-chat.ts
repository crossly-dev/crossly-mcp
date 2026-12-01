import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

const ID_PROP = {
  type: 'string',
  description:
    'Crossly order UUID from list_orders. The order must be on a marketplace with an order chat (409 otherwise).',
} as const;

/**
 * A marketplace's per-order buyer chat, one pair of tools for every platform. Mirrors /api/v1/orders/:id/order-chat.
 * Which marketplaces have one is their order-chat capability (Poshmark today). It is separate from listing / bundle
 * comments and from message_buyer.
 */
export const orderChat: ToolDef[] = [
  {
    name: 'order_chat_list',
    operation: 'getOrderOrderChat',
    description:
      "Read an order's buyer chat thread on the marketplace (Poshmark's order chat). Not listing or bundle comments. " +
      'Returns { orderId, platform, messages: [{ id, sender (buyer|seller|platform), body, sentAt (ISO), ' +
      'attachments? (image URLs) }], canSend }, oldest first; no thread yet = no messages. canSend says whether ' +
      "order_chat_send works on it. 409 when the order's marketplace has no order chat.",
    inputSchema: { type: 'object', properties: { id: ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      // A plain `${encodeURIComponent(id)}` — the v1-parity scanner reads the route from this template.
      const id = String((args as { id: string }).id);
      return apiGet(`/v1/orders/${encodeURIComponent(id)}/order-chat`);
    },
  },
  {
    name: 'order_chat_send',
    operation: 'createOrderOrderChat',
    description:
      "Send a message to an order's buyer chat on the marketplace (Poshmark's order chat). The sent message is " +
      "mirrored into the Crossly inbox. 409 when the order's marketplace has no order chat; use message_buyer or " +
      'the inbox tools there.' +
      ' Calls POST /api/v1/orders/{id}/order-chat; reference: https://crossly.net/docs/ref-orders.',
    inputSchema: {
      type: 'object',
      properties: {
        id: ID_PROP,
        body: { type: 'string', description: 'Message text, 1-2000 chars.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'body'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/order-chat`, body, idempotencyKey);
    },
  },
];
