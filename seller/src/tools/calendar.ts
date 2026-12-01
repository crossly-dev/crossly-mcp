import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The store calendar — everything on the store's clock in one read: scheduled listings, drops, live shows, timed
 * sales, events, rentals, scheduled workflow runs, vacation, estimated tax deadlines and goal period ends, with the
 * clashes between them. Backed by GET /v1/calendar. Read-only.
 */
const KINDS = [
  'scheduled_publish',
  'drop',
  'live_show',
  'sale',
  'event',
  'rental',
  'workflow_run',
  'vacation',
  'tax_deadline',
  'goal_period_end',
  'appointment',
];

export const calendarTools: ToolDef[] = [
  {
    name: 'calendar_list',
    description:
      "List the seller's store calendar between two dates, soonest first: scheduled listing publishes, brand and line " +
      'drops, live shows and auctions, timed sales and parties, events, rental bookings, the next runs of scheduled ' +
      'workflows, the vacation hold, estimated tax due dates, Analytics goal period ends and booked appointments. Each entry has `kind`, ' +
      '`title`, `startsAt` / `endsAt`, `href` (the dashboard page that manages it) and `conflict` + `conflicts[]` when ' +
      'it clashes with another entry (a drop during a live show, a timed sale while on vacation). Use it before ' +
      'scheduling something to find a free slot. Default window: a week back to 60 days ahead; at most 186 days.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Start: YYYY-MM-DD or an ISO 8601 date-time.' },
        to: { type: 'string', description: 'End: YYYY-MM-DD (that whole day) or an ISO 8601 date-time.' },
        kinds: { type: 'array', items: { type: 'string', enum: KINDS }, description: 'Only these kinds (default every kind).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const query: Record<string, unknown> = {};
      if (typeof args.from === 'string' && args.from) query.from = args.from;
      if (typeof args.to === 'string' && args.to) query.to = args.to;
      if (Array.isArray(args.kinds) && args.kinds.length) query.kinds = args.kinds.join(',');
      return apiGet('/v1/calendar', Object.keys(query).length ? query : undefined);
    },
  },
];
