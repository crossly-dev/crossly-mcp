import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival notifications + Experience Events (docs/creator/09 §4.14).
 *
 * Notifications: a creator writes a TEMPLATE (key, title, body with
 * {placeholders}); clean words without links go live at once, anything else
 * waits for Crossly review. Sends go only to players who turned the
 * experience's notifications on (13+, not banned, at most 2 a day each,
 * outside their quiet hours); every other send is logged as suppressed with
 * its reason. Server scripts send with Notifications.send(player, key, vars).
 *
 * Experience Events: scheduled moments on the game's card and the Games
 * Plaza's "Coming up" board; players RSVP and get a reminder 15 minutes before.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const KEY = { type: 'string', pattern: '^[a-z][a-z0-9_]{1,39}$', description: 'Template key, e.g. daily_reward.' } as const;
const EVENT = { type: 'string', format: 'uuid', description: 'The Experience Event id (from list_worlds_experience_events).' } as const;
const VARS = { type: 'object', additionalProperties: { type: ['string', 'number', 'boolean'] }, description: 'Placeholder values, e.g. {"coins": 50} (each ≤ 40 characters, no links).' } as const;
const WHEN = { type: 'string', format: 'date-time', description: 'ISO 8601 date-time, e.g. 2026-11-01T18:00:00Z.' } as const;

export const worldsEngageTools: ToolDef[] = [
  {
    name: 'list_worlds_notification_templates',
    operation: 'listWorldExperienceNotificationTemplates',
    description: 'An experience\'s notification templates with their review status (approved ones can be sent).',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/notification-templates`, {});
    },
  },
  {
    name: 'save_worlds_notification_template',
    operation: 'updateWorldExperienceNotificationTemplate',
    description: 'Create or reword a notification template. Title ≤ 60, body ≤ 180 characters, up to 5 {placeholders}, no links. Clean words are approved at once; flagged words wait for Crossly review. Rewording re-reviews.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, key: KEY, title: { type: 'string', maxLength: 60, description: 'Notification title; may use {placeholders}.' }, body: { type: 'string', maxLength: 180, description: 'Notification text; may use {placeholders}. Links send it to human review.' } }, required: ['experienceId', 'key', 'title', 'body'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, key, title, body } = args as { experienceId: string; key: string; title: string; body: string };
      return apiPut(`/v1/worlds/experiences/${experienceId}/notification-templates/${key}`, { title, body });
    },
  },
  {
    name: 'retire_worlds_notification_template',
    operation: 'createWorldExperienceNotificationTemplateRetire',
    description: 'Retire a notification template: sends by its key stop.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, key: KEY }, required: ['experienceId', 'key'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, key } = args as { experienceId: string; key: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/notification-templates/${key}/retire`, {});
    },
  },
  {
    name: 'send_worlds_notification',
    operation: 'createWorldExperienceNotification',
    description: 'Send an approved template to players by their per-experience id (sub; up to 100). Returns per player sent or suppressed with the reason (not_opted_in, player_daily_limit, quiet_hours, under_13, …).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, subs: { type: 'array', items: { type: 'string', maxLength: 64 }, minItems: 1, maxItems: 100, description: 'Player subject ids (the pairwise ids your experience sees), 1–100.' }, templateKey: KEY, vars: VARS }, required: ['experienceId', 'subs', 'templateKey'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, subs, templateKey, vars } = args as { experienceId: string; subs: string[]; templateKey: string; vars?: Record<string, unknown> };
      return apiPost(`/v1/worlds/experiences/${experienceId}/notifications`, { subs, templateKey, vars: vars ?? {} });
    },
  },
  {
    name: 'worlds_notification_report',
    operation: 'getWorldExperienceNotificationReport',
    description: 'Notification sends over the last N days (1–90, default 7): delivered, suppressed by reason, per template, and how many players turned notifications on.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, days: { type: 'integer', minimum: 1, maximum: 90, description: 'How many days back the report covers (default 7).' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, days } = args as { experienceId: string; days?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/notifications/report`, days ? { days } : {});
    },
  },
  {
    name: 'list_worlds_experience_events',
    operation: 'listWorldExperienceExperienceEvents',
    description: 'An experience\'s scheduled Experience Events (upcoming, live, last 30 days) with RSVP counts.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/experience-events`, {});
    },
  },
  {
    name: 'schedule_worlds_experience_event',
    operation: 'createWorldExperienceExperienceEvent',
    description: 'Schedule an Experience Event shown on the game\'s card and the Carnival Plaza\'s "Coming up" board (5 min–14 days long, ≤ 180 days ahead). With liveEventId it follows that live-ops event\'s schedule (omit startsAt/endsAt).',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP, title: { type: 'string', maxLength: 80, description: 'Event title shown to players.' }, description: { type: 'string', maxLength: 1000, description: 'What happens at the event.' }, startsAt: WHEN, endsAt: WHEN,
        thumbnailUrl: { type: 'string', maxLength: 512, description: 'Image URL for the event card (https).' }, placeId: { type: 'string', format: 'uuid', description: 'The place players join for the event (default: the start place).' }, liveEventId: { type: 'string', format: 'uuid', description: 'A live-ops event whose schedule this follows (then omit startsAt/endsAt).' },
      },
      required: ['experienceId', 'title'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/experience-events`, body);
    },
  },
  {
    name: 'update_worlds_experience_event',
    operation: 'updateWorldExperienceExperienceEvent',
    description: 'Change an Experience Event. A started event keeps its start; a new start time earns RSVPs a new reminder.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, eventId: EVENT, title: { type: 'string', maxLength: 80, description: 'Event title shown to players.' }, description: { type: 'string', maxLength: 1000, description: 'What happens at the event.' }, startsAt: WHEN, endsAt: WHEN, thumbnailUrl: { type: 'string', maxLength: 512, description: 'Image URL for the event card (https).' } },
      required: ['experienceId', 'eventId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, eventId, ...patch } = args as { experienceId: string; eventId: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/experiences/${experienceId}/experience-events/${eventId}`, patch);
    },
  },
  {
    name: 'cancel_worlds_experience_event',
    operation: 'createWorldExperienceExperienceEventCancel',
    description: 'Cancel an Experience Event (it leaves the game\'s card; no reminder goes out).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, eventId: EVENT }, required: ['experienceId', 'eventId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, eventId } = args as { experienceId: string; eventId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/experience-events/${eventId}/cancel`, {});
    },
  },
  {
    name: 'upcoming_worlds_experience_events',
    operation: 'listWorldExperienceEventUpcoming',
    description: 'Events across public Crossly Carnival experiences in the next 7 days (and live now), soonest first.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many upcoming events (default 20).' } }, additionalProperties: false },
    handler: (args) => {
      const { limit } = args as { limit?: number };
      return apiGet(`/v1/worlds/experience-events/upcoming`, limit ? { limit } : {});
    },
  },
  {
    name: 'rsvp_worlds_experience_event',
    operation: 'createWorldExperienceExperienceEventRsvp',
    description: 'RSVP to an Experience Event (going: true) or take it back. remind: true also turns the experience\'s notifications on for the 15-minute reminder.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, eventId: EVENT, going: { type: 'boolean', description: 'true = going, false = withdraw the RSVP.' }, remind: { type: 'boolean', description: 'Send a reminder push 15 minutes before (also turns the experience notifications on).' } }, required: ['experienceId', 'eventId', 'going'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, eventId, going, remind } = args as { experienceId: string; eventId: string; going: boolean; remind?: boolean };
      return apiPost(`/v1/worlds/experiences/${experienceId}/experience-events/${eventId}/rsvp`, { going, remind: remind ?? false });
    },
  },
  {
    name: 'set_worlds_notification_opt_in',
    operation: 'updateWorldExperienceNotificationOptIn',
    description: 'Turn an experience\'s notifications on or off for you.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, optedIn: { type: 'boolean', description: 'true = receive this experience notifications, false = stop them.' } }, required: ['experienceId', 'optedIn'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, optedIn } = args as { experienceId: string; optedIn: boolean };
      return apiPut(`/v1/worlds/experiences/${experienceId}/notifications/opt-in`, { optedIn, source: 'detail' });
    },
  },
  {
    name: 'get_worlds_notification_opt_in',
    operation: 'getWorldExperienceNotificationOptIn',
    description: 'Whether you turned the notifications of an experience on.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/notifications/opt-in`, {});
    },
  },
  {
    name: 'list_my_worlds_notification_opt_ins',
    operation: 'listWorldMeNotificationOptIns',
    description: 'Every Crossly Carnival experience whose notifications you turned on.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/worlds/me/notification-opt-ins`, {}),
  },
  {
    name: 'list_my_worlds_experience_events',
    operation: 'listWorldMeExperienceEvents',
    description: 'Experience Events you RSVPed to that have not ended.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/worlds/me/experience-events`, {}),
  },
  {
    name: 'upcoming_worlds_experience_events_for',
    operation: 'listWorldExperienceExperienceEventUpcoming',
    description: 'The upcoming and live Experience Events of one experience as players see them, with whether you are going.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/experience-events/upcoming`, {});
    },
  },
];
