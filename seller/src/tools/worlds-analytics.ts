import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival analytics + live ops (docs/creator/08): the numbers the Hub
 * dashboards show (aggregates only; breakdowns under 50 players suppressed),
 * custom-event queries, and live ops — remote config pushed to running
 * servers within seconds (versioned, instant rollback), A/B experiments with
 * always-valid intervals and guardrail auto-stop, scheduled live events,
 * alerts and the audit log. Reads need worlds:analytics / worlds:read;
 * changes need worlds:write and a Starter plan or higher.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const EXPERIMENT = { type: 'string', format: 'uuid', description: 'The experiment.' } as const;
const EVENT = { type: 'string', format: 'uuid', description: 'The live event.' } as const;
const DAY = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } as const;
const VALUES = { type: 'object', additionalProperties: true, description: 'Config keys → JSON values (≤ 64 KB in total).' } as const;
const TARGETING = {
  type: 'object',
  description: 'Who it applies to: versionIds (place versions), regions (ISO countries), platforms (web|godot|app), audience (new|returning), percent (0–100, stable per player).',
  additionalProperties: false,
  properties: {
    versionIds: { type: 'array', items: { type: 'string' } }, regions: { type: 'array', items: { type: 'string' } },
    platforms: { type: 'array', items: { type: 'string', enum: ['web', 'godot', 'app'] } }, audience: { type: 'string', enum: ['new', 'returning'] },
    percent: { type: 'integer', minimum: 0, maximum: 100 },
  },
} as const;
const NOTE = { type: 'string', maxLength: 200, description: 'Why (kept in the config history and audit log).' } as const;
const LIMIT = { type: 'integer', minimum: 1, maximum: 200, description: 'Page size (default 50).' } as const;
const EVENT_NAME = { type: 'string', maxLength: 80, description: 'Event name players see.' } as const;
const STARTS = { type: 'string', format: 'date-time', description: 'Start (ISO 8601).' } as const;
const ENDS = { type: 'string', format: 'date-time', description: 'End (ISO 8601; at most 90 days after the start).' } as const;
const TOPIC = { type: ['string', 'null'], description: 'Optional Messaging topic the platform publishes { event, state } to at start and end; null for none.' } as const;
const METRIC = 'd1 | d7 | playtime | session_length | revenue_per_player | payer_conversion | bounce | error_sessions | funnel:<name>:<step> | custom:<name>';
const ALERT_KINDS = ['crash_spike', 'script_error_spike', 'retention_drop', 'revenue_drop', 'revenue_spike', 'economy_inflation', 'experiment_guardrail'] as const;

export const worldsAnalyticsTools: ToolDef[] = [
  {
    name: 'get_worlds_analytics',
    operation: 'getWorldExperienceAnalytic',
    description: 'An analytics report for an experience. overview = CCU now, plays, DAU/MAU, D1/D7/D28, session length, revenue + payout estimate (the creator ledger); engagement = sessions, playtime, session-length histogram, by platform/source/region; retention = D1–D30 curve + cohort grid (segment all | src:<source> | pf:<platform>); monetization = revenue, ARPDAU, ARPPU, payer conversion, products, ledger; funnels; economy (sources vs sinks per currency, inflation warning); performance (tick ms p50/p95, crashes, script errors, client FPS by device, load time); custom (custom event totals); costs (what the experience costs the fleet: CPU-minutes, egress GB, server and player hours, estimated $ by day and region, cost per player-hour).',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        report: { type: 'string', enum: ['overview', 'engagement', 'retention', 'monetization', 'funnels', 'economy', 'performance', 'custom', 'costs'], description: 'Which report: overview | engagement | retention | monetization | funnels | economy | performance | custom | costs (see the tool description for what each holds).' },
        from: { ...DAY, description: 'First UTC day (YYYY-MM-DD); default 28 days ago.' },
        to: { ...DAY, description: 'Last UTC day; default today.' },
        segment: { type: 'string', description: 'retention: all | src:<source> | pf:<web|godot|app>.' },
        funnel: { type: 'string', description: 'funnels: one funnel by name.' },
        currency: { type: 'string', description: 'economy: one currency.' },
      },
      required: ['experienceId', 'report'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, report, ...query } = args as { experienceId: string; report: string } & Record<string, string>;
      return apiGet(`/v1/worlds/experiences/${experienceId}/analytics/${report}`, query);
    },
  },
  {
    name: 'query_worlds_custom_event',
    operation: 'createWorldExperienceAnalyticQuery',
    description: 'Chart one custom event (Analytics.logCustom) over at most 31 days: count, sum, avg of its value, or distinct players; by day or hour; optionally grouped by one of its fields (top 50 groups; groups under 50 players are suppressed).',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP, name: { type: 'string', description: 'The custom event name.' },
        from: { ...DAY, description: 'First UTC day (YYYY-MM-DD); the range is at most 31 days.' }, to: { ...DAY, description: 'Last UTC day (YYYY-MM-DD).' },
        agg: { type: 'string', enum: ['count', 'sum', 'avg', 'players'], description: 'count = events, sum / avg = of the event value, players = distinct players (default count).' },
        groupBy: { type: 'string', description: 'A field name of the event.' }, interval: { type: 'string', enum: ['day', 'hour'], description: 'Bucket size: day (default) or hour.' },
      },
      required: ['experienceId', 'name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/analytics/query`, body);
    },
  },
  {
    name: 'get_worlds_config',
    operation: 'getWorldExperienceConfig',
    description: 'The experience\'s remote config ({ values, rules }) and its version. Scripts read it with ConfigService.get / getFor.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/configs`);
    },
  },
  {
    name: 'put_worlds_config',
    operation: 'updateWorldExperienceConfig',
    description: 'Replace the whole remote config document. Running servers get it within seconds without a publish (scripts see ConfigService.Changed). Pass baseVersion (the version you read) so a newer save is never overwritten (409). Rules apply values to a targeted audience, in order.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP, values: VALUES,
        rules: { type: 'array', maxItems: 50, description: 'Targeted overrides, applied in order: { id, description?, when (targeting), values }.', items: { type: 'object', properties: { id: { type: 'string' }, description: { type: 'string' }, when: TARGETING, values: VALUES }, required: ['id', 'when', 'values'] } },
        baseVersion: { type: 'integer', minimum: 0, description: 'The config version you read (409 when a newer one was saved since).' }, note: NOTE,
      },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPut(`/v1/worlds/experiences/${experienceId}/configs`, body);
    },
  },
  {
    name: 'set_worlds_config_values',
    operation: 'updateWorldExperienceConfigValue',
    description: 'Set and/or remove individual config keys (the rest of the document is kept). Live within seconds on running servers.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, set: VALUES, remove: { type: 'array', items: { type: 'string' }, description: 'Config keys to delete.' }, note: NOTE }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/experiences/${experienceId}/configs/values`, body);
    },
  },
  {
    name: 'list_worlds_config_versions',
    operation: 'listWorldExperienceConfigVersions',
    description: 'Config history, newest first: version, changed keys, who, when, note.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, limit: LIMIT }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, limit } = args as { experienceId: string; limit?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/configs/versions`, limit ? { limit: String(limit) } : {});
    },
  },
  {
    name: 'rollback_worlds_config',
    operation: 'createWorldExperienceConfigRollback',
    description: 'Instant rollback: an earlier config version becomes the newest one (history is kept).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, version: { type: 'integer', minimum: 1, description: 'The earlier config version to restore (from list_worlds_config_versions).' } }, required: ['experienceId', 'version'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, version } = args as { experienceId: string; version: number };
      return apiPost(`/v1/worlds/experiences/${experienceId}/configs/rollback`, { version });
    },
  },
  {
    name: 'list_worlds_experiments',
    operation: 'listWorldExperienceExperiments',
    description: 'A/B experiments of an experience with status and live verdict.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/experiments`);
    },
  },
  {
    name: 'create_worlds_experiment',
    operation: 'createWorldExperienceExperiment',
    description: `Create a draft A/B experiment: 2–5 variants (the first is control) each with config values and a traffic weight; weights + holdoutPct = 100. Players are assigned by their per-experience id, stably. Primary metric and guardrails: ${METRIC}. Runs at least 7 days; a clearly harmed guardrail stops it automatically.`,
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP, key: { type: 'string', description: 'Stable id scripts use with ConfigService.variantOf(player, key).' }, name: { type: 'string', description: 'Display name.' }, hypothesis: { type: 'string', description: 'What you expect to change, and why.' },
        variants: { type: 'array', minItems: 2, maxItems: 5, description: 'The arms, control first: { name, weight (traffic %), values (config overrides) }.', items: { type: 'object', properties: { name: { type: 'string' }, weight: { type: 'integer', minimum: 1, maximum: 99 }, values: VALUES }, required: ['name', 'weight'] } },
        holdoutPct: { type: 'integer', minimum: 0, maximum: 50, description: 'Percent of eligible players kept out of every variant (they see the base config).' }, targeting: TARGETING, primaryMetric: { type: 'string', description: METRIC },
        guardrails: { type: 'array', maxItems: 5, description: `Metrics that must not get worse: { metric (${METRIC}), tolerance (0-1 relative drop allowed) }.`, items: { type: 'object', properties: { metric: { type: 'string' }, tolerance: { type: 'number', minimum: 0, maximum: 1 } }, required: ['metric'] } },
        minDays: { type: 'integer', minimum: 7, maximum: 90, description: 'Minimum run length in days before a verdict (default 7).' },
      },
      required: ['experienceId', 'key', 'variants'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/experiments`, body);
    },
  },
  {
    name: 'get_worlds_experiment_results',
    operation: 'getWorldExperienceExperiment',
    description: 'Experiment results per variant and metric: n, mean, difference, lift, fixed and always-valid 95% intervals (safe to read at any time), the verdict and a sample-size estimate.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, experimentId: EXPERIMENT }, required: ['experienceId', 'experimentId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, experimentId } = args as { experienceId: string; experimentId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/experiments/${experimentId}`);
    },
  },
  {
    name: 'update_worlds_experiment',
    operation: 'updateWorldExperienceExperiment',
    description: 'Edit an experiment. A draft may change anything but its key; a running one only its name and hypothesis.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP, experimentId: EXPERIMENT, name: { type: 'string', description: 'Display name.' }, hypothesis: { type: 'string', description: 'What you expect to change, and why.' },
        variants: { type: 'array', description: 'Draft only: the arms, control first: { name, weight, values }.' }, holdoutPct: { type: 'integer', description: 'Draft only: percent of players held out (0-50).' },
        targeting: TARGETING, primaryMetric: { type: 'string', description: `Draft only: ${METRIC}.` }, guardrails: { type: 'array', description: 'Draft only: { metric, tolerance } pairs that auto-stop the experiment when clearly harmed.' },
        minDays: { type: 'integer', description: 'Draft only: minimum run length in days (7-90).' },
      },
      required: ['experienceId', 'experimentId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, experimentId, ...body } = args as { experienceId: string; experimentId: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/experiences/${experienceId}/experiments/${experimentId}`, body);
    },
  },
  {
    name: 'start_worlds_experiment',
    operation: 'createWorldExperienceExperimentStart',
    description: 'Start a draft experiment: running servers begin assigning players within seconds.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, experimentId: EXPERIMENT }, required: ['experienceId', 'experimentId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, experimentId } = args as { experienceId: string; experimentId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/experiments/${experimentId}/start`, {});
    },
  },
  {
    name: 'stop_worlds_experiment',
    operation: 'createWorldExperienceExperimentStop',
    description: 'Stop a running experiment: every player sees the base config again.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, experimentId: EXPERIMENT, reason: { type: 'string', maxLength: 500, description: 'Why it was stopped (kept in the audit log).' } }, required: ['experienceId', 'experimentId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, experimentId, reason } = args as { experienceId: string; experimentId: string; reason?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/experiments/${experimentId}/stop`, reason ? { reason } : {});
    },
  },
  {
    name: 'ship_worlds_experiment',
    operation: 'createWorldExperienceExperimentShip',
    description: 'Ship a variant: its config values become the base config for everyone and the experiment ends.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, experimentId: EXPERIMENT, variant: { type: 'string', description: 'The variant name whose values become the base config.' } }, required: ['experienceId', 'experimentId', 'variant'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, experimentId, variant } = args as { experienceId: string; experimentId: string; variant: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/experiments/${experimentId}/ship`, { variant });
    },
  },
  {
    name: 'list_worlds_live_events',
    operation: 'listWorldExperienceEvents',
    description: 'Scheduled and live events of an experience (includeEnded for history).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, includeEnded: { type: 'boolean', description: 'Also list ended and cancelled events.' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, includeEnded } = args as { experienceId: string; includeEnded?: boolean };
      return apiGet(`/v1/worlds/experiences/${experienceId}/events`, includeEnded ? { includeEnded: 'true' } : {});
    },
  },
  {
    name: 'create_worlds_live_event',
    operation: 'createWorldExperienceEvent',
    description: 'Schedule a live event: start and end (ISO, ≤ 90 days long), config values that apply while it is live, and an optional Messaging topic the platform publishes { event, state } to at start and end. Real deadlines only.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, name: EVENT_NAME, startsAt: STARTS, endsAt: ENDS, values: VALUES, topic: TOPIC },
      required: ['experienceId', 'name', 'startsAt', 'endsAt'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/events`, body);
    },
  },
  {
    name: 'update_worlds_live_event',
    operation: 'updateWorldExperienceEvent',
    description: 'Reschedule or change a scheduled event; a live event may only move its end.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, eventId: EVENT, name: EVENT_NAME, startsAt: STARTS, endsAt: ENDS, values: VALUES, topic: TOPIC },
      required: ['experienceId', 'eventId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, eventId, ...body } = args as { experienceId: string; eventId: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/experiences/${experienceId}/events/${eventId}`, body);
    },
  },
  {
    name: 'cancel_worlds_live_event',
    operation: 'createWorldExperienceEventCancel',
    description: 'Cancel a scheduled event, or end a live one now.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, eventId: EVENT }, required: ['experienceId', 'eventId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, eventId } = args as { experienceId: string; eventId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/events/${eventId}/cancel`, {});
    },
  },
  {
    name: 'list_worlds_alerts',
    operation: 'listWorldExperienceAlerts',
    description: 'Alerts that fired for an experience, newest first: crash spikes, script error spikes, retention drops, revenue anomalies, economy inflation, experiments stopped by a guardrail.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, limit: LIMIT }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, limit } = args as { experienceId: string; limit?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/alerts`, limit ? { limit: String(limit) } : {});
    },
  },
  {
    name: 'get_worlds_alert_settings',
    operation: 'getWorldExperienceAlertSetting',
    description: 'Alert rules (on/off, threshold, inbox, webhook) and quiet hours.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/alerts/settings`);
    },
  },
  {
    name: 'put_worlds_alert_settings',
    operation: 'updateWorldExperienceAlertSetting',
    description: 'Change alert rules and quiet hours (warnings wait out quiet hours; critical alerts always go out).',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        quietStart: { type: ['integer', 'null'], minimum: 0, maximum: 23, description: 'Quiet hours start (hour 0-23, your local time); null = no quiet hours.' },
        quietEnd: { type: ['integer', 'null'], minimum: 0, maximum: 23, description: 'Quiet hours end (hour 0-23, your local time).' },
        utcOffsetMin: { type: 'integer', minimum: -840, maximum: 840, description: 'Your UTC offset in minutes, for the quiet hours.' },
        rules: { type: 'array', description: `Per alert kind (${ALERT_KINDS.join(' | ')}): enabled, threshold, inbox, webhook.`, items: { type: 'object', properties: { kind: { type: 'string', enum: [...ALERT_KINDS] }, enabled: { type: 'boolean' }, threshold: { type: 'number' }, inbox: { type: 'boolean' }, webhook: { type: 'boolean' } }, required: ['kind'] } },
      },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPut(`/v1/worlds/experiences/${experienceId}/alerts/settings`, body);
    },
  },
  {
    name: 'ack_worlds_alert',
    operation: 'createWorldExperienceAlertAck',
    description: 'Acknowledge an alert.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, alertId: { type: 'string', format: 'uuid', description: 'The alert (from list_worlds_alerts).' } }, required: ['experienceId', 'alertId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, alertId } = args as { experienceId: string; alertId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/alerts/${alertId}/ack`, {});
    },
  },
  {
    name: 'get_worlds_audit_log',
    operation: 'listWorldExperienceAudit',
    description: 'The live-ops audit log: every config save and rollback, experiment and event change, alert-setting change — who and when.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, cursor: { type: 'string', description: 'nextCursor from the previous page.' }, limit: LIMIT }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, cursor, limit } = args as { experienceId: string; cursor?: string; limit?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/audit`, { ...(cursor ? { cursor } : {}), ...(limit ? { limit: String(limit) } : {}) });
    },
  },
];
