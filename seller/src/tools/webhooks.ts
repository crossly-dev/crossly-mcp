import { apiGet, apiPost, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const webhooksTools: ToolDef[] = [
  {
    name: 'list_webhooks',
    operation: 'listWebhooks',
    description:
      "List the seller's webhooks of every type (signed JSON, Slack, Discord, Teams, Telegram, Google Chat, " +
      'Mattermost, Zapier/Make): where Crossly sends events and notify.* automation messages. Each row has kind, ' +
      'name, url, events[], eventDelivery (false = automation only), enabled, lastDeliveryAt, and lastError if ' +
      'the most recent delivery failed; appName names the OAuth app that registered it. Optional filters: q, ' +
      'status (healthy|failing|disabled), event, kind, failing=true; paging page/pageSize.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search text.' },
        status: {
          type: 'string',
          enum: ['healthy', 'failing', 'disabled'],
          description:
            'healthy = enabled and delivering; failing = enabled but recent deliveries fail; disabled = turned off.',
        },
        event: { type: 'string', description: 'Only endpoints subscribed to this event.' },
        kind: {
          type: 'string',
          enum: ['json', 'slack', 'discord', 'teams', 'telegram', 'google_chat', 'mattermost', 'basecamp', 'zapier'],
          description: 'Only webhooks of this type.',
        },
        failing: { type: 'boolean', description: 'Only endpoints whose recent deliveries are failing.' },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Webhooks per page, 1-100.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) =>
      storeGet('/v1/webhooks', {
        storefrontId: args.storefrontId,
        q: args.q,
        status: args.status,
        event: args.event,
        kind: args.kind,
        failing: args.failing === undefined ? undefined : String(args.failing),
        page: args.page,
        pageSize: args.pageSize,
      }),
  },
  {
    name: 'register_webhook',
    operation: 'createWebhook',
    description:
      "Register a webhook of any type (list_webhook_types names each type's fields). kind json (default): the " +
      'response includes a `secret` — RETURN THIS ONCE to the user and tell them to store it; Crossly signs every ' +
      'delivery with an HMAC using it and the receiver MUST verify the signature header. Chat types (slack, discord, ' +
      "teams, google_chat, mattermost, basecamp) take the channel's incoming-webhook (Basecamp: chatbot) url; telegram takes botToken + chatId. " +
      'eventDelivery false = automation only (a notify.destination step target that hears no events). Pick events ' +
      'carefully — sending all events to a noisy endpoint can rate-limit other deliveries. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['json', 'slack', 'discord', 'teams', 'telegram', 'google_chat', 'mattermost', 'basecamp', 'zapier'],
          description: 'The webhook type. Default json. Fixed after create.',
        },
        url: {
          type: 'string',
          format: 'uri',
          description:
            'HTTPS URL Crossly will POST to (every type but telegram). Must respond 2xx within 10s; otherwise we retry with backoff.',
        },
        botToken: {
          type: 'string',
          description: 'telegram only: the bot token from @BotFather. Stored encrypted, never shown again.',
        },
        chatId: {
          type: 'string',
          description: 'telegram only: the chat or channel id, e.g. -1001234567890 or @mychannel.',
        },
        channel: { type: 'string', description: 'mattermost only: optional channel override.' },
        headers: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'json only: extra request headers.',
        },
        name: { type: 'string', maxLength: 80, description: 'Label the seller sees, e.g. "#sales channel".' },
        eventDelivery: { type: 'boolean', description: 'false = automation only (hears no events). Default true.' },
        events: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Event names to subscribe to, from list_webhook_events (the one event catalog; e.g. ["listing.sold","offer.received","message.received"]). An unknown name is refused. Empty = nothing (paused).',
          default: [],
        },
        description: {
          type: 'string',
          maxLength: 500,
          description: 'Optional human-readable description.',
        },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return storeSend('POST', '/v1/webhooks', body, idempotencyKey);
    },
  },
  {
    name: 'list_webhook_events',
    operation: 'listWebhookEvents',
    description:
      'List every event a webhook can subscribe to (the one event catalog that the web and app pickers, the v1 API and ' +
      'crossly dev read): id, group, label, description, and trigger = a workflow can start on it too. Use these ids in ' +
      'register_webhook / update_webhook events.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/webhooks/events'),
  },
  {
    name: 'decide_notification_action',
    operation: 'createNotifyAction',
    description:
      'Decide a notification button from its signed token (the token a phone push, browser push or one-tap email ' +
      'button carries): accept or decline an offer, apply or skip a price change, buy a label, approve or reject a ' +
      'workflow step. Single use, your own account only; recorded in Activity as workspace.notify_action_taken with ' +
      'via = the channel the token was minted for. Errors: expired (410), already decided (409).',
    inputSchema: {
      type: 'object',
      properties: { token: { type: 'string', description: 'The signed action token.' } },
      required: ['token'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/notify/actions', { token: args.token }),
  },
  {
    name: 'list_webhook_types',
    operation: 'listWebhookTypes',
    description:
      'List the webhook types Crossly can send to (json, slack, discord, teams, telegram, google_chat, mattermost, basecamp, ' +
      "zapier): each one's label, what it is for, the fields register_webhook needs for it and whether it is signed.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/webhooks/types'),
  },
  {
    name: 'update_webhook',
    operation: 'updateWebhook',
    description:
      'Edit a webhook: name, description, events, enabled (turning it back on resets its failure count), ' +
      'eventDelivery, and its destination fields (url, botToken, chatId, channel, headers). The type never changes: ' +
      'register a new webhook for another type. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Webhook UUID from list_webhooks.' },
        name: { type: 'string', maxLength: 80, description: 'Label the seller sees, e.g. "#sales channel".' },
        description: { type: 'string', maxLength: 500, description: 'Optional human-readable description.' },
        events: { type: 'array', items: { type: 'string' }, description: 'Event names from list_webhook_events.' },
        enabled: {
          type: 'boolean',
          description: 'false turns it off; true turns it back on and resets its failure count.',
        },
        eventDelivery: { type: 'boolean', description: 'false = automation only (hears no events).' },
        url: {
          type: 'string',
          format: 'uri',
          description: 'The new HTTPS URL Crossly POSTs to (every type but telegram).',
        },
        botToken: {
          type: 'string',
          description: 'telegram only: a new bot token. Stored encrypted, never shown again.',
        },
        chatId: {
          type: 'string',
          description: 'telegram only: the chat or channel id, e.g. -1001234567890 or @mychannel.',
        },
        channel: { type: 'string', description: 'mattermost only: optional channel override.' },
        headers: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'json only: extra request headers.',
        },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return storeSend('PATCH', `/v1/webhooks/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_webhook',
    operation: 'deleteWebhook',
    description:
      'Delete a webhook endpoint. Any in-flight delivery attempts are abandoned. The HMAC signing secret ' +
      'is permanently lost — re-registering generates a fresh one. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Webhook UUID from list_webhooks.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend(
        'DELETE',
        `/v1/webhooks/${encodeURIComponent(args.id as string)}`,
        { storefrontId: args.storefrontId },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'test_webhook',
    operation: 'createWebhookTest',
    description:
      "Test one of the seller's webhooks. json/zapier: a synthetic test.ping delivery; returns the deliveryId to match " +
      'against the receiver logs (to verify HMAC parsing). A chat type (Slack, Discord, Teams, Telegram, Google Chat, ' +
      'Mattermost): a test message now; an error says why it did not land. With `event` (for example order.created), ' +
      'a sample of that event instead, its payload marked test: true. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Webhook UUID from list_webhooks.' },
        event: {
          type: 'string',
          description: 'Optional event name to send a sample of (see list_webhook_events), e.g. order.created. Omit for test.ping.',
        },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend(
        'POST',
        `/v1/webhooks/${encodeURIComponent(args.id as string)}/test`,
        { storefrontId: args.storefrontId, ...(args.event ? { event: args.event } : {}) },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'list_webhook_deliveries',
    operation: 'listWebhookDeliveries',
    description:
      'List deliveries to one webhook, newest first (kept 30 days): event name and id, status pending/succeeded/failed, ' +
      'attempts, last HTTP status and error, and the payload. Use it to find events a receiver missed, then ' +
      'redeliver_webhook_delivery.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Webhook UUID from list_webhooks.' },
        status: {
          type: 'string',
          enum: ['pending', 'succeeded', 'failed'],
          description:
            'Only deliveries in this state: pending (queued or retrying), succeeded (the receiver answered 2xx), failed (retries exhausted).',
        },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Max deliveries to return (1-100).' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeGet(`/v1/webhooks/${encodeURIComponent(args.id as string)}/deliveries`, {
        status: args.status,
        limit: args.limit,
        storefrontId: args.storefrontId,
      }),
  },
  {
    name: 'redeliver_webhook_delivery',
    operation: 'createWebhookDeliveryRedeliver',
    description:
      'Re-send one past webhook delivery: a new delivery id with the same event id and payload, so a receiver that ' +
      'dedupes on the event id ignores it if it already processed it. Refused when the webhook is disabled.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Webhook UUID from list_webhooks.' },
        deliveryId: { type: 'string', description: 'Delivery id from list_webhook_deliveries.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'deliveryId'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend(
        'POST',
        `/v1/webhooks/${encodeURIComponent(args.id as string)}/deliveries/${encodeURIComponent(args.deliveryId as string)}/redeliver`,
        { storefrontId: args.storefrontId },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'get_webhook_delivery',
    description:
      'Get one webhook delivery in full: event, status, attempts, the request Crossly sent (body and non-secret ' +
      'headers) and how the receiver answered (HTTP status, response body cut to 2,000 characters, latency in ms). ' +
      'Use it to tell the seller why a delivery failed.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Webhook UUID from list_webhooks.' },
        deliveryId: { type: 'string', description: 'Delivery id from list_webhook_deliveries.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id', 'deliveryId'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeGet(
        `/v1/webhooks/${encodeURIComponent(args.id as string)}/deliveries/${encodeURIComponent(args.deliveryId as string)}`,
        { storefrontId: args.storefrontId },
      ),
  },
  {
    name: 'rotate_webhook_secret',
    description:
      "Rotate a signed (json) webhook's HMAC signing secret. The response's `secret` is shown ONCE: return it to the " +
      'user and tell them to store it. For 24 h (until previousValidUntil) every delivery is signed with both the old ' +
      'and the new secret, so their receiver keeps verifying while they swap it. Only json webhooks have a secret. ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Webhook UUID from list_webhooks.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend(
        'POST',
        `/v1/webhooks/${encodeURIComponent(args.id as string)}/rotate-secret`,
        { storefrontId: args.storefrontId },
        args.idempotencyKey as string | undefined,
      ),
  },
];
