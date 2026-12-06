import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

const AREAS = [
  'listings',
  'inventory',
  'orders',
  'shipping',
  'messages',
  'automations',
  'connections',
  'settings',
  'billing',
  'account',
  'emails',
];

/** The list and histogram filters (the v1 `/action-log` querystring). */
const FILTERS = {
  platform: { type: 'string', description: 'Restrict to one marketplace, e.g. "poshmark".' },
  action: {
    type: 'string',
    description:
      'A canonical action key, e.g. "listing.delist", "order.sale", "connection.reconnect" (or a legacy verb).',
  },
  category: { type: 'string', description: 'Coarse bucket, e.g. "listing", "connection", "offer", "order".' },
  area: { type: 'string', enum: AREAS, description: 'Every action of one seller area (what the dashboard groups by).' },
  status: {
    type: 'string',
    enum: ['pending', 'success', 'failure', 'partial', 'skipped'],
    description: 'Use "failure" to find what broke.',
  },
  source: { type: 'string', description: 'Where it originated: web | mobile | api | sdk | mcp | worker | …' },
  targetType: { type: 'string', description: 'What it operated on: listing | inventory_item | order | …' },
  targetId: { type: 'string', description: 'With targetType: events about that one object.' },
  actorUserId: { type: 'string', description: 'Only what one team member did (ids from action_log_facets).' },
  q: {
    type: 'string',
    description:
      'A search in the activity query language (`action:listing.* -outcome:failure "free text"`, up to 512 chars), ' +
      'ANDed with the other filters. translate_action_log_search turns a question in words into one.',
  },
  since: { type: 'string', description: 'ISO timestamp — only events at/after this (inclusive).' },
  until: { type: 'string', description: 'ISO timestamp — only events before this (exclusive).' },
} as const;

const pickFilters = (args: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(FILTERS).map((k) => [k, args[k]]));

export const actionLogTools: ToolDef[] = [
  {
    name: 'list_action_log',
    operation: 'listActionLog',
    description:
      "List the seller's Activity Log, newest first: every action the seller, a team member, a rule, a sale or " +
      'Crossly itself took across marketplaces. Each event has `view`, the plain-words rendering to quote to the ' +
      'user: view.title ("Delisted from Mercari"), view.sentence, view.by ("You", "Rule “Weekly drop”"), ' +
      'view.fields, and on a failure view.failure.headline + advice (what to do next). Use it to explain what ' +
      'happened to an item, debug a failed crosspost or audit recent activity. Filter by area, action key, ' +
      'platform, status, team member, target and a since/until window. Page with `cursor` = pagination.nextCursor.',
    inputSchema: {
      type: 'object',
      properties: {
        ...FILTERS,
        cursor: { type: 'string', description: 'pagination.nextCursor of the previous page.' },
        at: {
          type: 'string',
          description: 'ISO time to jump to: the page starts at the newest event at or before it.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 50, description: 'Events to return (1-200).' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/action-log', { ...pickFilters(args), cursor: args.cursor, at: args.at, limit: args.limit }),
  },
  {
    name: 'action_log_facets',
    operation: 'getActionLogFacet',
    description:
      "Filter options of the seller's Activity Log over the last 90 days: areas with their action keys, labels and " +
      'counts, the team members who acted, platforms and outcomes. Call it first to find valid filter values.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/action-log/facets'),
  },
  {
    name: 'action_log_histogram',
    operation: 'listActionLogHistogram',
    description:
      'How many Activity Log events happened per UTC day for the same filters as list_action_log (default the ' +
      'last 30 days). Answers "when did the failures start" or "how busy was last week".',
    inputSchema: { type: 'object', properties: { ...FILTERS }, additionalProperties: false },
    handler: (args) => apiGet('/v1/action-log/histogram', pickFilters(args)),
  },
  {
    name: 'get_action_log_event',
    operation: 'getActionLog',
    description:
      'One Activity Log event by id: its `view` (title, sentence, fields, who did it, failure advice), the ' +
      'marketplace steps it took (view.steps), and for a bulk job or rule run its children (view.children). ' +
      '`detail` is the typed data behind the view; `debug` is free-form support context. Use before ' +
      'get_action_log_calls.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Event id from list_action_log.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/action-log/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'get_action_log_calls',
    operation: 'listActionLogCalls',
    description:
      'Fetch the outbound platform HTTP calls under one action-log event (oldest first). Answers "what was sent / ' +
      'what went wrong": platform, operation, method, host, status code, latency, error class/message, and the ' +
      'proxy + recipe id used (never the URL path or bodies). This is the wire-level detail for debugging a ' +
      'failed marketplace action — pass the event id from list_action_log.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Event id from list_action_log.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/action-log/${encodeURIComponent(args.id as string)}/calls`),
  },
  {
    name: 'create_action_log_export',
    operation: 'createActionLogExport',
    description:
      'Queue an export of the Activity Log: every event (csv, ndjson, pdf) or a summary report (pdf, ndjson). ' +
      'Returns the export with its id and state; poll get_action_log_export until state is "done", then give the ' +
      'user the download link /api/v1/action-log/exports/{id}/download (a file, not something to read here). ' +
      'Exports never contain IP addresses.',
    inputSchema: {
      type: 'object',
      properties: {
        format: {
          type: 'string',
          enum: ['csv', 'ndjson', 'pdf'],
          description: 'csv = a spreadsheet, ndjson = one JSON event per line, pdf = a printable report.',
        },
        report: {
          type: 'string',
          enum: ['events', 'summary'],
          default: 'events',
          description: 'events = every matching event; summary = counts by action, outcome and day (pdf or ndjson).',
        },
        filters: {
          type: 'object',
          description:
            'Which events to export (all of them in the retention window when left out). area, platform, category, ' +
            'source and targetId work with csv or ndjson events only, not pdf or summary.',
          properties: {
            action: FILTERS.action,
            actorUserId: FILTERS.actorUserId,
            status: { type: 'string', enum: ['success', 'failure'] },
            targetType: FILTERS.targetType,
            targetId: FILTERS.targetId,
            area: FILTERS.area,
            platform: FILTERS.platform,
            category: FILTERS.category,
            source: FILTERS.source,
            q: FILTERS.q,
            since: FILTERS.since,
            until: FILTERS.until,
          },
          additionalProperties: false,
        },
      },
      required: ['format'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost('/v1/action-log/exports', { format: args.format, report: args.report, filters: args.filters }),
  },
  {
    name: 'translate_action_log_search',
    operation: 'createActionLogSearchTranslate',
    description:
      'Turn a question about the Activity Log in words ("failed delists on Mercari last week") into a search: ' +
      'returns q (pass it as `q` to list_action_log, action_log_histogram or a csv/ndjson export), an ' +
      'explanation and the assumptions made. Nothing is run. A not-found error with details.code "not_enabled" ' +
      'means it is off for this account: use the ordinary filters instead.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: 'The question, in the seller’s words (up to 2000 bytes).' } },
      required: ['text'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/action-log/search/translate', { text: args.text }),
  },
  {
    name: 'get_action_log_export',
    operation: 'getActionLogExport',
    description: 'The state of one Activity Log export (queued / running / done / failed, rows, expiry).',
    inputSchema: {
      type: 'object',
      properties: { exportId: { type: 'string', description: 'Export id from create_action_log_export.' } },
      required: ['exportId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/action-log/exports/${encodeURIComponent(args.exportId as string)}`),
  },
];
