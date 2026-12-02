/**
 * The seller's safety verbs on one inbox thread: report the buyer to Crossly's trust team, or hide the thread and
 * block the buyer (POST /v1/inbox/conversations/:id/{report,block}, api-v1 routes/v1/write/inbox-moderation.ts).
 * Spread into inboxTools (tools/inbox.ts), where reading and answering the thread live.
 *
 * No `operation` yet: the v1 routes are new and the generated operation table (src/generated, from the API's OpenAPI
 * emit) picks them up on the next `generate` run; then each tool names its operationId
 * (createInboxConversationReport, createInboxConversationBlock).
 */
import { apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const CONVERSATION_ID = {
  type: 'string',
  description: 'Crossly conversation UUID: the `id` field from list_conversations (not the marketplace thread id).',
} as const;

export const inboxModerationTools: ToolDef[] = [
  {
    name: 'conversation_report',
    description:
      "Report a conversation's buyer (or one of their messages, messageId) to Crossly's trust team for spam, a scam, " +
      'harassment, an off-platform payment request or offensive content. Any marketplace thread can be reported; on ' +
      'a Crossly thread the buyer is the reported member. Nothing is sent to the buyer and the thread stays in the ' +
      'inbox (use conversation_block_buyer to hide it). Returns { ok: true }.',
    inputSchema: {
      type: 'object',
      properties: {
        id: CONVERSATION_ID,
        reason: {
          type: 'string',
          enum: ['spam', 'scam_or_fraud', 'harassment', 'off_platform_payment', 'offensive', 'other'],
          description: 'Why the buyer is reported.',
        },
        details: { type: 'string', maxLength: 2000, description: 'Optional note for the trust team (max 2000 chars).' },
        messageId: {
          type: 'string',
          description:
            'Optional: the UUID of one message in this conversation to report (from conversation_messages); left ' +
            'out = the conversation as a whole.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/inbox/conversations/${encodeURIComponent(id)}/report`, body, idempotencyKey);
    },
  },
  {
    name: 'conversation_block_buyer',
    description:
      'Hide a conversation from the inbox and, on a Crossly thread, block its buyer from messaging or buying from ' +
      'the seller again. Confirm with the user first. Returns { blocked, hidden: true }: blocked is false on a ' +
      'marketplace thread (eBay, Poshmark…), which is hidden but whose buyer only the marketplace itself can block.',
    inputSchema: {
      type: 'object',
      properties: { id: CONVERSATION_ID, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as { id: string; idempotencyKey?: string };
      return apiPost(`/v1/inbox/conversations/${encodeURIComponent(id)}/block`, {}, idempotencyKey);
    },
  },
];
