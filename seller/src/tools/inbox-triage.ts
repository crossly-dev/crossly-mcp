/**
 * Inbox team triage (feature inbox-assign-snooze-sla): who can be assigned, and the inbox settings (the needs-reply SLA
 * thresholds and the auto-assign rules). Assigning and snoozing one thread is conversation_update; many at once is
 * bulk_conversation_action; listing by assignee or snoozed is list_conversations (tools/inbox.ts).
 */
import { apiGet, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const inboxTriageTools: ToolDef[] = [
  {
    name: 'list_inbox_assignees',
    operation: 'getInboxAssignee',
    description:
      'Who a conversation can be assigned to: the account owner and every active teammate, as ' +
      '{ assignees: [{ userId, displayName, email, avatarUrl, isOwner }], me }. Use a userId from here as ' +
      'assigneeUserId in conversation_update or bulk_conversation_action, or as assignee in list_conversations.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/inbox/assignees'),
  },
  {
    name: 'get_inbox_settings',
    operation: 'getInboxSetting',
    description:
      "The seller's inbox settings: warnHours and breachHours (how long a buyer may wait before a thread's " +
      '"Waiting" chip turns amber, then red; measured from firstUnansweredAt on each conversation) and ' +
      'autoAssignRules (each { id, platform, label, assigneeUserId }: the first rule a newly active thread matches ' +
      'assigns it).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/inbox/settings'),
  },
  {
    name: 'update_inbox_settings',
    operation: 'updateInboxSetting',
    description:
      'Change the inbox settings. Fields left out keep their value; autoAssignRules, when sent, replaces the whole ' +
      'list. Returns the saved settings. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        slaWarnHours: {
          type: 'integer',
          minimum: 1,
          maximum: 720,
          description: 'Hours a buyer may wait before the chip turns amber.',
        },
        slaBreachHours: {
          type: 'integer',
          minimum: 1,
          maximum: 720,
          description: 'Hours before it turns red. Must be at or after slaWarnHours (a 400 otherwise).',
        },
        autoAssignRules: {
          type: 'array',
          maxItems: 50,
          description:
            'The whole rule list, first match wins. Each rule names a platform (e.g. "ebay"), a conversation label, ' +
            'or both, and an assigneeUserId from list_inbox_assignees; a rule naming neither is a 400.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Keep an existing rule’s id; omit for a new rule.' },
              platform: { type: ['string', 'null'], description: 'Marketplace id, or null for any.' },
              label: { type: ['string', 'null'], description: 'Conversation label, or null for any.' },
              assigneeUserId: { type: 'string', description: 'The owner or an active teammate.' },
            },
            required: ['assigneeUserId'],
            additionalProperties: false,
          },
        },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut('/v1/inbox/settings', body, idempotencyKey);
    },
  },
];
