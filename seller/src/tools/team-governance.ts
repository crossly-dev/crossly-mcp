import { apiGet, apiPatch } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Team governance (feature team-governance): the rules on teammates' seats, all the account owner's. Mirrors
 * /v1/team/security and /v1/team/members/:id/governance.
 *
 *   two-step sign-in   require an authenticator app or a passkey of every teammate; one without it is refused
 *                      (403 team_seat_blocked) until they set it up
 *   access window      a teammate's end date: after it their access stops (they stay on the team, so it can be
 *                      extended); the owner is told three days before
 *   working hours      {tz, days, start, end}: outside them the teammate is refused
 *
 * `operation` is left off until the published OpenAPI carries these paths (the next spec regen).
 */

const MEMBER_ID = {
  type: 'string',
  format: 'uuid',
  description: 'The team member id (`id` from list_team_members, not their user id).',
} as const;

const HHMM = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' } as const;

export const teamGovernanceTools: ToolDef[] = [
  {
    name: 'get_team_security_policy',
    description:
      "The team's two-step sign-in rule (account owner only): { requireTwoFactor, members: [{ id, name, " +
      'hasSecondFactor }], membersWithoutSecondFactor }. hasSecondFactor null = could not be checked just now.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/team/security'),
  },
  {
    name: 'update_team_security_policy',
    description:
      'Require (or stop requiring) two-step sign-in of every teammate (account owner only). Teammates without a ' +
      'second factor are refused at once until they set one up: check get_team_security_policy first.',
    inputSchema: {
      type: 'object',
      properties: { requireTwoFactor: { type: 'boolean', description: 'true = every teammate must use two-step sign-in; false = optional.' }, ...IDEMPOTENCY_PROP },
      required: ['requireTwoFactor'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPatch('/v1/team/security', body, idempotencyKey);
    },
  },
  {
    name: 'get_team_member_governance',
    description:
      "A teammate's access window and working hours: { accessExpiresAt, workingHours, accessSummary, hoursSummary, " +
      "state ('active' | 'access_expired' | 'outside_working_hours') }.",
    inputSchema: { type: 'object', properties: { memberId: MEMBER_ID }, required: ['memberId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/team/members/${encodeURIComponent(String(args.memberId))}/governance`),
  },
  {
    name: 'update_team_member_governance',
    description:
      "Set or clear a teammate's access window and/or working hours (account owner only). null clears either; " +
      'leave one out to keep it. The end date must be in the future.',
    inputSchema: {
      type: 'object',
      properties: {
        memberId: MEMBER_ID,
        accessExpiresAt: {
          type: ['string', 'null'],
          format: 'date-time',
          description: 'When their access ends (ISO 8601 with an offset, in the future); null = no end date.',
        },
        workingHours: {
          type: ['object', 'null'],
          description: 'When they may work; null = any time.',
          properties: {
            tz: { type: 'string', description: 'IANA time zone, e.g. "America/New_York".' },
            days: {
              type: 'array',
              items: { type: 'integer', minimum: 0, maximum: 6 },
              minItems: 1,
              maxItems: 7,
              description: 'Days a window starts on: 0 = Sunday … 6 = Saturday.',
            },
            start: { ...HHMM, description: '"HH:MM", 24-hour.' },
            end: { ...HHMM, description: '"HH:MM", 24-hour; before start = an overnight window.' },
          },
          required: ['tz', 'days', 'start', 'end'],
          additionalProperties: false,
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['memberId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, memberId, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPatch(`/v1/team/members/${encodeURIComponent(String(memberId))}/governance`, body, idempotencyKey);
    },
  },
];
