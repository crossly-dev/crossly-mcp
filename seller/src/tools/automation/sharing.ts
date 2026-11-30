import { apiDelete, apiGet, apiPatch, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/**
 * Sharing schedules — Automation › Sharing in the app: closet shares, party shares and bumps per marketplace on a
 * schedule (rounds per day inside an active window, an order, a pace, per-round and daily caps, filters, optional
 * follow-back and return shares). Each one compiles to a managed workflow (tag managed_by=sharing) that the
 * workflow tools can turn on or off but not edit or delete: change it with these tools. The store's automation
 * guardrails (automation_guardrails_get) apply on top.
 */
const BASE = '/v1/automation/sharing-schedules';

const SETTINGS = {
  action: { type: 'string', enum: ['share', 'bump'], description: 'share (closet / party shares) or bump. Default share.' },
  source: {
    type: 'string',
    enum: ['closet', 'party'],
    description: 'closet = the seller\'s own live listings; party = the same listings also shared into partyIds (shares only).',
  },
  partyIds: { type: 'array', items: { type: 'string' }, maxItems: 10, description: 'Poshmark party (event) ids, with source "party".' },
  order: {
    type: 'string',
    enum: ['top_down', 'bottom_up', 'random', 'price_low_high', 'price_high_low'],
    description: 'Which listings go first: newest (top_down), oldest (bottom_up), random, or by price. Default random.',
  },
  pace: {
    type: 'string',
    enum: ['gentle', 'steady', 'brisk', 'fast'],
    description: 'Pause between shares: gentle 15 s, steady 8 s, brisk 4 s, fast 2 s (bumps: 5 / 3 / 2 / 1 minutes per batch of five).',
  },
  perRunCap: { type: 'integer', minimum: 1, maximum: 500, description: 'At most this many listings per round. Default 100.' },
  dailyCap: { type: ['integer', 'null'], minimum: 1, maximum: 6000, description: 'At most this many per day across the rounds; null = no extra cap.' },
  window: {
    type: 'object',
    properties: { start: { type: 'string', description: 'HH:MM, 24-hour.' }, end: { type: 'string', description: 'HH:MM, after start, same day.' } },
    required: ['start', 'end'],
    additionalProperties: false,
    description: 'The active window the rounds are spread over. Default 09:00-21:00.',
  },
  days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, minItems: 1, description: 'Weekdays it runs, 0 = Sunday. Default every day.' },
  roundsPerDay: { type: 'integer', minimum: 1, maximum: 12, description: 'Rounds a day, spread evenly over the window on 15-minute slots. Default 3.' },
  timezone: { type: 'string', description: 'IANA time zone of the window, e.g. "America/New_York". Default UTC.' },
  filters: {
    type: 'object',
    properties: {
      priceMinCents: { type: ['integer', 'null'], minimum: 0, description: 'Integer CENTS.' },
      priceMaxCents: { type: ['integer', 'null'], minimum: 0, description: 'Integer CENTS.' },
      minAgeDays: { type: ['integer', 'null'], minimum: 0, description: 'Only listings listed at least this many days.' },
      maxAgeDays: { type: ['integer', 'null'], minimum: 0, description: 'Only listings listed at most this many days.' },
      category: { type: ['string', 'null'], description: 'Category contains.' },
    },
    additionalProperties: false,
    description:
      'Which listings each round shares: a price range in CENTS, how long they have been listed (days) and a category. ' +
      'Replaced whole when sent; null fields are no limit.',
  },
  followBack: { type: 'boolean', description: 'Also follow back new followers each round (where the marketplace supports it).' },
  returnShare: { type: 'boolean', description: 'Also share back people who engaged with the most-liked listings (share schedules only).' },
} as const;

const idArg = { id: { type: 'string', description: 'The sharing schedule id (from sharing_schedules_list).' } };

export const sharingSchedules: ToolDef[] = [
  {
    name: 'sharing_schedules_options',
    description:
      'Every marketplace a sharing schedule can run on and what it supports there: `actions` (share and/or bump), ' +
      '`parties`, `followBack`, `returnShare`. Read it before creating a schedule.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`${BASE}/options`),
  },
  {
    name: 'sharing_schedules_list',
    description:
      "The seller's sharing schedules: per marketplace, the settings (`config`), a one-line `summary`, the round " +
      'times, listings per round, `enabled`, the last and the next run, and the workflow it runs as.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(BASE),
  },
  {
    name: 'sharing_schedule_get',
    description:
      'One sharing schedule: its settings, summary, round times, whether it is on (and why it is paused), its workflow ' +
      'and its last and next run.',
    inputSchema: { type: 'object', properties: { ...idArg }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`${BASE}/${encodeURIComponent(String(args.id))}`),
  },
  {
    name: 'sharing_schedule_create',
    description:
      'Create a sharing schedule for one marketplace. Only `platform` is required; every unsent setting defaults ' +
      '(share the closet 3 rounds a day 09:00-21:00 every day, 100 a round, random order, steady pace). It starts on ' +
      'unless `enabled` is false. Tell the seller what it will do first.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Marketplace id, e.g. "poshmark", "depop", "grailed".' },
        name: { type: 'string', maxLength: 120, description: 'Schedule name shown on the Sharing page. Default e.g. "Share on Poshmark".' },
        enabled: { type: 'boolean', description: 'On (true) or paused (false).' },
        ...SETTINGS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args;
      return apiPost(BASE, body, idempotencyKey as string | undefined);
    },
  },
  {
    name: 'sharing_schedule_update',
    description:
      'Change a sharing schedule: any setting (the marketplace is fixed), or `enabled` alone to pause / resume. ' +
      'Only the fields sent change; `filters` is replaced whole when sent.',
    inputSchema: {
      type: 'object',
      properties: { ...idArg, name: { type: 'string', maxLength: 120, description: 'Schedule name shown on the Sharing page. Default e.g. "Share on Poshmark".' }, enabled: { type: 'boolean', description: 'On (true) or paused (false).' }, ...SETTINGS, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args;
      return apiPatch(`${BASE}/${encodeURIComponent(String(id))}`, body, idempotencyKey as string | undefined);
    },
  },
  {
    name: 'sharing_schedule_delete',
    description: 'Remove a sharing schedule. Its workflow is archived; its past runs stay readable.',
    inputSchema: { type: 'object', properties: { ...idArg, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`${BASE}/${encodeURIComponent(String(args.id))}`, args.idempotencyKey as string | undefined),
  },
  {
    name: 'sharing_schedule_run_now',
    description: 'Share now: run one round of the schedule right away, on or off (the guardrails still apply).',
    inputSchema: { type: 'object', properties: { ...idArg, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`${BASE}/${encodeURIComponent(String(args.id))}/run`, {}, args.idempotencyKey as string | undefined),
  },
];
