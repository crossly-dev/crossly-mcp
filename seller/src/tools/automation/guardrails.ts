import { apiGet, apiPost, apiPut } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/**
 * Automation guardrails — the store-wide brakes every automation runs under, whatever the workflow says: a pause
 * switch, quiet hours, a daily limit per marketplace and action (shares, follows, relists, offers, price_changes),
 * and price safety on every automated price change. In the app: Automations › Settings.
 */
const ACTIONS = ['shares', 'follows', 'relists', 'offers', 'price_changes', 'likes'];

export const automationGuardrails: ToolDef[] = [
  {
    name: 'automation_guardrails_get',
    description:
      "Read the store's automation guardrails: `pausedNow` (whether automations are paused right now), `pausedUntil`, " +
      '`quietHours` ({ start, end, tz, days }), `limits` (every daily limit in force per marketplace and action, with ' +
      'the recommended value; `custom` true when the seller set it), and price safety in basis points ' +
      '(`maxSingleDropBps`, `maxDropPer30dBps`, `minMarginBps`; null = off) plus `protectedTags`. Pass ' +
      '`includeUsage: true` to also get today\'s counters (`used` against `cap`).',
    inputSchema: {
      type: 'object',
      properties: { includeUsage: { type: 'boolean', description: "Also return today's usage against each limit." } },
      additionalProperties: false,
    },
    handler: async (args) => {
      const guardrails = await apiGet('/v1/automation/guardrails');
      if (args.includeUsage !== true) return guardrails;
      return { guardrails, usage: await apiGet('/v1/automation/guardrails/usage') };
    },
  },
  {
    name: 'automation_guardrails_set',
    description:
      "Change the store's automation guardrails; only the fields you send change. Daily limits: `platformCaps` " +
      "replaces the seller's own limits, e.g. { poshmark: { shares: 6000, follows: 800 } } (a missing action falls " +
      'back to the recommended limit; going above it risks Poshmark share jail and bans, so say so to the seller). ' +
      'At a limit, a workflow step waits for the next local day. Quiet hours: { start: "22:00", end: "07:00", tz?, ' +
      'days? } or null. Price safety in basis points (2500 = 25%), null = off. Tell the seller what will change first.',
    inputSchema: {
      type: 'object',
      properties: {
        quietHours: {
          type: ['object', 'null'],
          description: 'The quiet window steps that act on marketplaces wait out, or null for none.',
          properties: {
            start: { type: 'string', description: 'HH:MM, 24-hour.' },
            end: { type: 'string', description: 'HH:MM, 24-hour.' },
            tz: { type: ['string', 'null'], description: "IANA time zone; null = the seller's own." },
            days: { type: ['array', 'null'], items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays the window starts on, 0 = Sunday. Empty = every day.' },
          },
          required: ['start', 'end'],
          additionalProperties: false,
        },
        platformCaps: {
          type: 'object',
          description: `Per marketplace id, per action (${ACTIONS.join(', ')}): a per-day limit (0-100000).`,
          additionalProperties: {
            type: 'object',
            properties: Object.fromEntries(ACTIONS.map((a) => [a, { type: 'integer', minimum: 0, maximum: 100000 }])),
            additionalProperties: false,
          },
        },
        maxSingleDropBps: { type: ['integer', 'null'], minimum: 1, maximum: 10000, description: 'Largest single automated price drop, basis points.' },
        maxDropPer30dBps: { type: ['integer', 'null'], minimum: 1, maximum: 10000, description: 'Largest drop below the 30-day high, basis points.' },
        minMarginBps: { type: ['integer', 'null'], minimum: 0, maximum: 9900, description: 'Share of the price kept above cost, basis points.' },
        protectedTags: { type: 'array', items: { type: 'string' }, description: 'Listings with one of these tags are never repriced by automation.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args;
      return apiPut('/v1/automation/guardrails', body, idempotencyKey as string | undefined);
    },
  },
  {
    name: 'automation_pause',
    description:
      "Pause every automation of the store (the kill switch, e.g. before a vacation or when a marketplace warns the " +
      'seller). Runs still start and queue, but steps that share, follow, relist, send offers or change prices skip. ' +
      '`until` (ISO time) lifts the pause by itself.',
    inputSchema: {
      type: 'object',
      properties: {
        until: { type: 'string', description: 'ISO 8601 time the pause ends by itself. Omit to pause until resumed.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost('/v1/automation/pause', typeof args.until === 'string' ? { until: args.until } : {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'automation_resume',
    description: "Resume the store's automations (lift the pause).",
    inputSchema: { type: 'object', properties: { ...IDEMPOTENCY_PROP }, additionalProperties: false },
    handler: (args) => apiPost('/v1/automation/resume', {}, args.idempotencyKey as string | undefined),
  },
];
