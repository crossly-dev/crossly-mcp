/**
 * Listing A/B experiment tools (docs/ANALYTICS-EXPERIMENTS.md, ANALYTICS-API §9). Reads need `analytics:read`,
 * writes `analytics:write`. Spread into `analyticsTools` (../analytics.ts), which registry.ts registers.
 */
import { apiDelete, apiGet, apiPatch, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from '../types.js';

const enc = encodeURIComponent;

const VERDICTS =
  'Verdicts per arm vs A: b_better / a_better = significant (p below 0.05, Bonferroni-adjusted for 3-4 arms) after ' +
  'at least 7 days; leading_b / leading_a = p below 0.2, not proven; no_difference = the minimums are met, 14+ days ' +
  'ran and nothing separated; insufficient = not enough data yet (rates need 100+ views per arm and 5+ events; per-day ' +
  'counts need 7+ exposure days per arm and 10+ events). "sale" is reported descriptively, never tested. Sequential ' +
  '(before/after) results carry caveat before_after: listing age and season are confounders, say so.';

const ID_PROP = { id: { type: 'string', description: 'The experiment id (from list_experiments).' } };

export const ANALYTICS_EXPERIMENT_TOOL_DEFS: ToolDef[] = [
  {
    name: 'list_experiments',
    operation: 'getAnalyticExperiment',
    description:
      'Your listing A/B experiments, newest first: name, kind (split = 2-4 listings over the same window; sequential ' +
      '= one listing before vs after a change), field under test, primary metric, status, days running, arm count, the ' +
      'current verdict and the winner label once declared. Paged ({ rows, page }). analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['all', 'running', 'concluded', 'draft'],
          description: 'all (default); running = collecting data; concluded = an outcome was declared; draft = not started.',
        },
        page: { type: 'integer', minimum: 1, description: '1-indexed page. Default 1.' },
        size: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page, at most 100. Default 20.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/experiments', { status: args.status, page: args.page, size: args.size }),
  },
  {
    name: 'get_experiment',
    operation: 'getAnalyticExperimentById',
    description:
      'One experiment in full: each arm (listing, platform, snapshot at start, window, exposure days, views, favorites, ' +
      'offers, sold and days to sale, every rate), the primary-metric test of each arm against A with lift, 95% CI ' +
      'and p-value, guardrail tests (never decide the winner), the daily series, and a recommendation (keep_running, ' +
      `declare_winner, stop_no_difference, extend). ${VERDICTS} analytics:read.`,
    inputSchema: { type: 'object', properties: { ...ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/analytics/experiments/${enc(String(args.id))}`),
  },
  {
    name: 'create_experiment',
    operation: 'createAnalyticExperiment',
    description:
      'Start a listing A/B experiment. split: 2-4 LIVE platform listings, observed over the same window; arms on the ' +
      'same marketplace are clean, arms on different marketplaces only with field marketplace, and channels whose views ' +
      'are reported differently cannot use view-based metrics. sequential: exactly one platform listing; A = up to 14 ' +
      'days before changeAt (needs 3+ days of stats), B = after; with field price, applyPrice changes the price for you, ' +
      'otherwise the seller makes the change. Choose primaryMetric by question: favorite_rate (favorites / views) for ' +
      'photos and titles, view_to_offer_rate (offers / views) for price, views_per_day for reach, sale only to report ' +
      'outcomes (never significance-tested). Confirm with the user before starting. analytics:write.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short name, e.g. "Lifestyle cover vs flat lay". 1-120 characters.' },
        hypothesis: { type: 'string', description: 'What you expect and why, up to 1000 characters.' },
        kind: {
          type: 'string',
          enum: ['split', 'sequential'],
          description: 'split = different listings at the same time; sequential = one listing, before vs after a change.',
        },
        field: {
          type: 'string',
          enum: ['title', 'price', 'photos', 'description', 'shipping', 'category', 'marketplace', 'other'],
          description: 'The one thing that differs between arms (or changes, for sequential). marketplace = the channel itself is under test.',
        },
        primaryMetric: {
          type: 'string',
          enum: ['favorite_rate', 'view_to_offer_rate', 'views_per_day', 'favorites_per_day', 'offers_per_day', 'sale'],
          description: 'The metric that decides the winner: favorite_rate = favorites / views; view_to_offer_rate = offers / views; *_per_day = count / days live; sale = sold or not (descriptive only).',
        },
        plannedDays: { type: 'integer', minimum: 7, maximum: 60, description: 'Planned length in days, 7-60. Default 14.' },
        arms: {
          type: 'array',
          minItems: 1,
          maxItems: 4,
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', enum: ['A', 'B', 'C', 'D'], description: 'Arm label; A is the baseline.' },
              platformListingId: { type: 'string', description: 'A platform listing (one channel of a listing) you own.' },
            },
            required: ['platformListingId'],
          },
          description: 'split: 2-4 distinct platform listings ([{ platformListingId }], the first is A); sequential: exactly one.',
        },
        changeAt: { type: 'string', description: 'sequential only: when the change happens, ISO 8601 with offset. Default now.' },
        applyPrice: {
          type: 'object',
          properties: { newPriceCents: { type: 'integer', minimum: 1, description: 'The new price in integer CENTS.' } },
          required: ['newPriceCents'],
          description: 'sequential + field price only: { newPriceCents } in integer CENTS (2500 = $25.00); Crossly applies the new price to the listing at changeAt.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['name', 'kind', 'field', 'primaryMetric', 'arms'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as { idempotencyKey?: string } & Record<string, unknown>;
      return apiPost('/v1/analytics/experiments', body, idempotencyKey);
    },
  },
  {
    name: 'update_experiment',
    operation: 'updateAnalyticExperiment',
    description: 'Rename an experiment, or change its hypothesis, notes or planned end. Does not change the arms. analytics:write.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ID_PROP,
        name: { type: 'string', description: 'New name, 1-120 characters.' },
        hypothesis: { type: ['string', 'null'], description: 'New hypothesis; null clears it.' },
        notes: { type: ['string', 'null'], description: 'Free notes, up to 5000 characters; null clears them.' },
        plannedEndAt: { type: ['string', 'null'], description: 'New planned end, ISO 8601 with offset; null clears it.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...patch } = args as { id: string; idempotencyKey?: string } & Record<string, unknown>;
      return apiPatch(`/v1/analytics/experiments/${enc(id)}`, patch, idempotencyKey);
    },
  },
  {
    name: 'stop_experiment',
    operation: 'createAnalyticExperimentStop',
    description:
      'Stop an experiment: no data after now is counted, and the result freezes. Stopping early (before the planned ' +
      'end or before the minimums are met) makes an "insufficient" verdict likely. Confirm first. analytics:write.',
    inputSchema: { type: 'object', properties: { ...ID_PROP, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/analytics/experiments/${enc(String(args.id))}/stop`, {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'declare_experiment_winner',
    operation: 'createAnalyticExperimentDeclare',
    description:
      'Record an experiment\'s outcome and conclude it: conclusion winner with the winning arm\'s id, or no_difference / ' +
      'inconclusive with winnerArmId null. Declare a winner only on a b_better / a_better verdict (get_experiment); a ' +
      `leading_* verdict is not proof. ${VERDICTS} analytics:write.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...ID_PROP,
        conclusion: {
          type: 'string',
          enum: ['winner', 'no_difference', 'inconclusive'],
          description: 'winner = one arm won (needs winnerArmId); no_difference = the test ran fully and nothing separated; inconclusive = not enough data.',
        },
        winnerArmId: { type: ['string', 'null'], description: 'The winning arm id (from get_experiment arms[].id); null unless conclusion is winner.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'conclusion', 'winnerArmId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        `/v1/analytics/experiments/${enc(String(args.id))}/declare`,
        { conclusion: args.conclusion, winnerArmId: args.winnerArmId ?? null },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'delete_experiment',
    operation: 'deleteAnalyticExperiment',
    description: 'Delete an experiment and its results. The listings are untouched. Irreversible: confirm first. analytics:write.',
    inputSchema: { type: 'object', properties: { ...ID_PROP, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/analytics/experiments/${enc(String(args.id))}`, args.idempotencyKey as string | undefined),
  },
];
