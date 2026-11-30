import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const VERBS = ['publish', 'delist', 'relist'];

/**
 * The scheduled queue (feature scheduled-queue-calendar): every publish, delist and relist booked for later. Read the
 * queue, book listings at a time or on a drip over days (booking again moves a listing), take one off.
 */
export const listingScheduleTools: ToolDef[] = [
  {
    name: 'list_scheduled',
    description:
      'The seller\'s scheduled queue in a window, soonest first: each entry `key`, `listingId`, `title`, `verb` ' +
      '(publish, delist or relist), `platforms` (null = every marketplace it is live on), `runAt` (ISO) and ' +
      '`actionId` (null for a publish). Default window now to 31 days on; at most 62 days.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'ISO 8601 start (default now).' },
        to: { type: 'string', description: 'ISO 8601 end (default 31 days after from).' },
        verb: { type: 'string', enum: VERBS, description: 'Only this kind of booking.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as Record<string, unknown>;
      const query: Record<string, string> = {};
      for (const k of ['from', 'to', 'verb']) if (typeof a[k] === 'string') query[k] = a[k] as string;
      return apiGet('/v1/listings/scheduled', Object.keys(query).length > 0 ? query : undefined);
    },
  },
  {
    name: 'schedule_listings',
    description:
      'Book listings to publish, delist or relist later. mode "at": all at `at`. mode "drip": `perDay` a day from ' +
      '`startAt`, or spread across `times` ("HH:MM" in `tz`) each day. publish needs `platforms` unless the listing ' +
      'already has some booked; delist / relist without `platforms` act on every marketplace it is live on. Booking ' +
      'a listing again moves it (reschedule; "now" = the current time). A delist takes listings down: do it when the ' +
      'seller asked. Returns { scheduled, skipped[], firstAt, lastAt, days, message }.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Listing ids.' },
        verb: { type: 'string', enum: VERBS, description: 'Default publish.' },
        mode: { type: 'string', enum: ['at', 'drip'], description: 'at = all at one time (`at`); drip = a few a day (`perDay` from `startAt`, or at `times`).' },
        at: { type: 'string', description: 'mode at: ISO 8601 with an offset.' },
        perDay: { type: 'number', description: 'mode drip: listings a day.' },
        startAt: { type: 'string', description: 'mode drip: ISO 8601 with an offset.' },
        times: { type: 'array', items: { type: 'string' }, description: 'mode drip: "HH:MM" times of the day.' },
        tz: { type: 'string', description: "The seller's IANA time zone (reads `times`)." },
        platforms: { type: 'array', items: { type: 'string' }, description: 'Marketplace ids.' },
        confirmOverFreeQuota: { type: 'boolean', description: 'The seller accepted a marketplace listing fee.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['ids', 'mode'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/schedule', body, idempotencyKey);
    },
  },
  {
    name: 'unschedule_listing',
    description:
      'Take a listing off the scheduled queue: its scheduled publish is cleared (a draft stays a draft) and its ' +
      'pending delist / relist cancelled. `verb` or `actionId` clears only that booking.',
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'The listing id.' },
        verb: { type: 'string', enum: VERBS, description: 'Clear only this booking: its scheduled publish, delist or relist. Omit for all.' },
        actionId: { type: 'string', description: 'One booking (from list_scheduled).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listingId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        listingId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/listings/${encodeURIComponent(listingId)}/unschedule`, body, idempotencyKey);
    },
  },
];
