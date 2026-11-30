import { apiGet, apiPatch } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * When and to whom seller alerts go (feature notification-routing-quiet-digest). Mirrors
 * PATCH /v1/account/notification-preferences (quiet hours, digest; GET is get_notification_preferences, whose answer
 * carries them as `schedule`) and GET/PATCH /v1/team/alert-routing.
 *
 *   quiet hours   between start and end (local, in tz) push, browser push, Telegram and email wait; the groups in
 *                 allowUrgent still come through. What waited goes out as one summary when they end
 *   digest        the groups listed never ping one by one: they arrive in one email and one push, daily or weekly
 *   routing       per store and alert group: which teammates get those alerts, and whether the owner still does
 *
 * The bell is never held. `operation` is left off until the published OpenAPI carries these paths (the next regen).
 */

const GROUP = {
  type: 'string',
  enum: ['sales', 'listings', 'accounts', 'automations', 'vault', 'business', 'rentals', 'growth'],
} as const;
const HHMM = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' } as const;
const STORE = {
  type: 'string',
  format: 'uuid',
  description: 'The store; leave it out for the store the token works in (else the default store).',
} as const;

export const notificationRoutingTools: ToolDef[] = [
  {
    name: 'update_notification_schedule',
    description:
      "Set when the person's alerts reach them: quiet hours and the daily / weekly digest, for themselves or (with " +
      'storefrontId) one store they work in. quietHours null = none; inherit [quietHours|digest] hands a store part ' +
      'back to their own. Returns the same view as get_notification_preferences (its `schedule` shows the result). Only change ' +
      'what the person asked for. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        storefrontId: { type: ['string', 'null'], format: 'uuid', description: 'A store override; leave out for their own.' },
        quietHours: {
          type: ['object', 'null'],
          properties: {
            start: { ...HHMM, description: '"HH:MM", 24-hour.' },
            end: { ...HHMM, description: '"HH:MM"; before start = runs past midnight.' },
            tz: { type: 'string', description: 'IANA time zone, e.g. "America/New_York".' },
            allowUrgent: { type: 'array', items: GROUP, description: 'Groups that still come through.' },
          },
          required: ['start', 'end', 'tz'],
          additionalProperties: false,
          description: 'Hours when alerts wait (except allowUrgent groups) and go out as one summary after; null = none.',
        },
        digest: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['off', 'daily', 'weekly'], description: 'off = no digest; daily or weekly = one email and push.' },
            hour: { type: 'integer', minimum: 0, maximum: 23, description: 'Local hour it goes out.' },
            weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'Weekly: 0 = Sunday … 6 = Saturday.' },
            tz: { type: 'string', description: 'IANA time zone.' },
            groups: { type: 'array', items: GROUP, description: 'The groups that wait for the digest.' },
          },
          required: ['mode', 'hour', 'tz', 'groups'],
          additionalProperties: false,
          description: 'Alert groups that never ping one by one but arrive together, daily or weekly.',
        },
        inherit: {
          type: 'array',
          items: { type: 'string', enum: ['quietHours', 'digest'] },
          description: 'With storefrontId: these parts follow their own schedule again.',
        },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPatch('/v1/account/notification-preferences', body, idempotencyKey);
    },
  },
  {
    name: 'get_alert_routing',
    description:
      'Who gets each alert group of a store: { storefrontId, storeName, canManage, members: [{ userId, name, email }], ' +
      'groups: [{ id, label, description, rule: { memberUserIds, includeOwner, channels, updatedAt } }] }. ' +
      'updatedAt null = the default (the owner only). members are the teammates who may be picked.',
    inputSchema: { type: 'object', properties: { storefrontId: STORE }, additionalProperties: false },
    handler: (args) => {
      const id = typeof args.storefrontId === 'string' ? `?storefrontId=${encodeURIComponent(args.storefrontId)}` : '';
      return apiGet(`/v1/team/alert-routing${id}`);
    },
  },
  {
    name: 'update_alert_routing',
    description:
      "Set who gets one alert group's alerts in a store (the owner, or a teammate with team.manage there): the " +
      'teammates (userIds from get_alert_routing members), whether the owner still gets them, and channels the ' +
      'teammates never get (false). memberUserIds [] with includeOwner true = back to the owner only. Returns the ' +
      "store's routing. Pass an idempotencyKey on retries.",
    inputSchema: {
      type: 'object',
      properties: {
        storefrontId: STORE,
        group: {
          ...GROUP,
          description:
            'The alert group: sales, listings, accounts (marketplace sign-ins), automations, vault, business, rentals or growth.',
        },
        memberUserIds: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
          maxItems: 25,
          description: 'Teammates who get them (userIds from get_alert_routing members); [] = none.',
        },
        includeOwner: { type: 'boolean', description: 'Default true.' },
        channels: {
          type: 'object',
          properties: { email: { type: 'boolean' }, push: { type: 'boolean' }, inApp: { type: 'boolean' } },
          additionalProperties: false,
          description: 'Channels the teammates get them on; false = never on that one.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['group', 'memberUserIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPatch('/v1/team/alert-routing', body, idempotencyKey);
    },
  },
];
