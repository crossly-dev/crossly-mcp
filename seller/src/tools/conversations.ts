import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, PAGINATION_PROPS, ToolDef } from './types.js';

/**
 * Buyer conversations for channel apps (scopes messages:read / messages:write,
 * or inbox:*): find the thread about an order, read it, reply. Replies go out
 * on the marketplace the buyer wrote on, through the same send path as the inbox.
 */
export const conversationsTools: ToolDef[] = [
  {
    name: 'list_buyer_conversations',
    operation: 'listConversations',
    description:
      'List buyer conversations, newest activity first. Pass orderId for the conversation(s) about an order (same ' +
      'marketplace, its listing, its buyer) — usually zero or one; listingId for a listing; updatedSince to poll for new ' +
      'activity; search to find a thread by buyer name or subject. Then read one with get_buyer_conversation_messages.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PAGINATION_PROPS,
        orderId: { type: 'string', description: 'Crossly order UUID from list_orders.' },
        listingId: { type: 'string', description: 'Crossly listing UUID.' },
        platform: { type: 'string', description: 'Marketplace slug, e.g. "ebay", "poshmark", "crossly".' },
        updatedSince: { type: 'string', description: 'ISO 8601 date-time: only threads with activity at or after it.' },
        search: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Free text: threads whose buyer username or subject contains it (case-insensitive).',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/conversations', args),
  },
  {
    name: 'get_buyer_conversation_messages',
    operation: 'listConversationMessages',
    description:
      "A conversation's messages, oldest first. sender is buyer | seller; your replies carry deliveryStatus " +
      'sending → sent | failed.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Conversation UUID from list_buyer_conversations.' },
        page: { type: 'integer', minimum: 1, description: '1-indexed page.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Messages per page (1-200, default 50).' },
        since: { type: 'string', description: 'ISO 8601 date-time: only messages sent at or after it.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...query } = args as Record<string, unknown> & { id: string };
      return apiGet(`/v1/conversations/${encodeURIComponent(id)}/messages`, query);
    },
  },
  {
    name: 'reply_to_buyer_conversation',
    operation: 'createConversationMessage',
    description:
      'Reply to the buyer in a conversation, on its marketplace. Confirm the text with the user first — it is sent to a ' +
      "real buyer. Returns the message with deliveryStatus 'sending' until the marketplace confirms; " +
      'reply_not_supported when the thread cannot take a reply (a no-reply sender, a platform with no reply wire).' +
      ' Calls POST /api/v1/conversations/{id}/messages; reference: https://crossly.net/docs/ref-conversations.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Conversation UUID from list_buyer_conversations.' },
        body: { type: 'string', description: 'Message text, max 8000 chars.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'body'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/conversations/${encodeURIComponent(id)}/messages`, body, idempotencyKey);
    },
  },
];
