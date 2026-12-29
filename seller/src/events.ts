/**
 * The MCP Events extension (`io.modelcontextprotocol/events`, SEP-3415) on the hosted endpoint, in POLL mode:
 * `events/list` names the event types, `events/poll` returns what happened since the client's cursor.
 *
 * ── NOTHING NEW IS RECORDED ──────────────────────────────────────────
 * Each event type is a read of a log the api already keeps, made AS THE CALLER through the same /v1 routes a tool
 * uses, so the token's scopes and the account's ownership apply on every poll:
 *
 *   crossly.sale.recorded          GET /v1/detected-events/events?kinds=sale,multi_item_sale   (activity:read)
 *   crossly.offer.received         GET /v1/detected-events/events?kinds=offer_received         (activity:read)
 *   crossly.order.needs_shipping   GET /v1/orders?status=needs_fulfillment                     (orders:read)
 *
 * All three lists are ordered newest first by a creation time that never changes, which is what makes a cursor
 * sound: the cursor is the creation time of the newest row the client has seen (plus the ids at that instant, for
 * rows created in the same millisecond). A poll walks back from the newest row until it meets the cursor and
 * returns what it passed, oldest first. If the gap is longer than it walks (MAX_PAGES pages), the poll says so with
 * `truncated: true` and returns the newest part.
 *
 * ── STATELESS ────────────────────────────────────────────────────────
 * The position lives in the client's cursor and nowhere else. Nothing is kept per client, so either api container
 * answers any poll. That is also why the two other delivery modes are not offered: `events/stream` needs a
 * long-lived response, and `events/subscribe` needs a store of webhook subscriptions and a sender.
 *
 * ── WHAT IS DELIVERED ────────────────────────────────────────────────
 * A small payload: ids, the marketplace, a title, the time. Enough to decide whether to look; the details are
 * read with the tools (get_order, list_crossly_offers…), under the same authorization as any tool call.
 *
 * A token without the scope a log needs is refused with the extension's `forbidden` error naming the scope.
 */
import { fromJsonSchema, type JsonSchemaType, type ServerExtension } from '@modelcontextprotocol/server';
import { type EventResult, EventsError, EventsExtension } from '@modelcontextprotocol/server/ext/events';

import { apiGet } from './api.js';

/** Rows asked for per page, and pages walked per poll (so at most 200 rows are read to bridge a gap). */
const PAGE_SIZE = 50;
export const MAX_PAGES = 4;
/** How long a client should wait between polls. These logs are fed by detection that itself runs on minutes. */
export const NEXT_POLL_MS = 60_000;

/** One row of a log, reduced to what a cursor and a payload need. */
export interface LogRow {
  id: string;
  /** ISO creation time: the order of the log, and it never changes. */
  at: string;
  data: Record<string, unknown>;
}

/** One page of a log, newest first. `next`: how to ask for the page after it, or null on the last. */
interface LogPage {
  rows: LogRow[];
  next: string | null;
}

interface EventSource {
  name: string;
  description: string;
  /** The scope the log's route asks for, named in the `forbidden` error. */
  scope: string;
  payload: Record<string, unknown>;
  /** One page, newest first. `since`: rows created at or after it are enough. `next`: a previous page's `next`. */
  page(args: EventArgs, since: string | null, next: string | null): Promise<LogPage>;
}

interface EventArgs {
  /** Only this marketplace. */
  platform?: string;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const clean = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

/** A page of the detected-events log for some kinds (`{ data, pagination: { nextCursor } }`, newest first). */
function detectedEvents(kinds: string) {
  return async (args: EventArgs, since: string | null, next: string | null): Promise<LogPage> => {
    const res = rec(
      await apiGet('/v1/detected-events/events', {
        kinds,
        limit: PAGE_SIZE,
        ...(args.platform ? { platforms: args.platform } : {}),
        ...(since ? { since } : {}),
        ...(next ? { cursor: next } : {}),
      }),
    );
    const rows: LogRow[] = [];
    for (const raw of Array.isArray(res.data) ? res.data : []) {
      const row = rec(raw);
      const event = rec(row.event);
      const id = str(row.id);
      const at = str(row.createdAt);
      // `legacy`: rows of the older history shown under the log; they are not events of this log.
      if (!id || !at || row.legacy === true) continue;
      rows.push({
        id,
        at,
        data: clean({
          kind: str(event.kind),
          platform: str(rec(event.scope).platform),
          title: str(row.title),
          orderId: str(row.orderId),
          listingId: str(row.listingId),
          occurredAt: str(event.occurredAt),
        }),
      });
    }
    return { rows, next: str(rec(res.pagination).nextCursor) };
  };
}

const EVENT_BASE = {
  kind: { type: 'string', description: 'What was detected.' },
  platform: { type: 'string', description: 'The marketplace id it happened on.' },
  title: { type: 'string', description: 'The listing or order it is about, in words.' },
  orderId: { type: 'string', description: 'The Crossly order, when there is one (get_order).' },
  listingId: { type: 'string', description: 'The Crossly listing, when it is known (get_listing).' },
  occurredAt: { type: 'string', description: 'When it happened on the marketplace (ISO 8601).' },
} as const;

export const EVENT_SOURCES: readonly EventSource[] = [
  {
    name: 'crossly.sale.recorded',
    description:
      "A sale was recorded on one of the seller's marketplaces. Carries ids only: read the money and the buyer " +
      'with list_sales or get_order.',
    scope: 'activity:read',
    payload: EVENT_BASE,
    page: detectedEvents('sale,multi_item_sale'),
  },
  {
    name: 'crossly.offer.received',
    description:
      "A buyer made an offer on one of the seller's listings. Carries ids only: read the offer with the offer and " +
      'conversation tools, and answer it only when the seller asks.',
    scope: 'activity:read',
    payload: EVENT_BASE,
    page: detectedEvents('offer_received'),
  },
  {
    name: 'crossly.order.needs_shipping',
    description:
      'A new order is waiting to be shipped (it was created in the needs_fulfillment status). Carries ids only: ' +
      'read the address and the items with get_order.',
    scope: 'orders:read',
    payload: {
      orderId: { type: 'string', description: 'The Crossly order (get_order).' },
      orderNumber: { type: 'string', description: 'The number the buyer sees, when the order has one.' },
      platform: { type: 'string', description: 'The marketplace id the order came from.' },
      listingId: { type: 'string', description: 'The Crossly listing that sold, when it is known.' },
    },
    page: async (args, _since, next) => {
      const page = next ? Number(next) : 1;
      const res = rec(
        await apiGet('/v1/orders', {
          status: 'needs_fulfillment',
          limit: PAGE_SIZE,
          page,
          ...(args.platform ? { platform: args.platform } : {}),
        }),
      );
      const list = Array.isArray(res.data) ? res.data : [];
      const rows: LogRow[] = [];
      for (const raw of list) {
        const row = rec(raw);
        const id = str(row.id);
        const at = str(row.createdAt);
        if (!id || !at) continue;
        rows.push({
          id,
          at,
          data: clean({
            orderId: id,
            orderNumber: str(row.orderNumber),
            platform: str(row.platform),
            listingId: str(row.listingId),
          }),
        });
      }
      return { rows, next: list.length >= PAGE_SIZE ? String(page + 1) : null };
    },
  },
];

/** A position in a log: the creation time of the newest row seen, and the ids seen at exactly that time. */
interface Watermark {
  t: string;
  ids: string[];
}

export function encodeCursor(mark: Watermark): string {
  return Buffer.from(JSON.stringify(mark), 'utf8').toString('base64url');
}

/** Null for anything that is not a cursor this module wrote. */
export function decodeCursor(cursor: string): Watermark | null {
  try {
    const mark = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<Watermark>;
    if (typeof mark.t !== 'string' || Number.isNaN(Date.parse(mark.t)) || !Array.isArray(mark.ids)) return null;
    return { t: mark.t, ids: mark.ids.filter((id): id is string => typeof id === 'string').slice(0, 500) };
  } catch {
    return null; // not base64 JSON: not one of ours
  }
}

const ms = (iso: string): number => Date.parse(iso);

/** The cursor after delivering `rows` (oldest first) from `mark`: the last row's time, and every id at that time. */
function advance(mark: Watermark, rows: readonly LogRow[]): Watermark {
  const last = rows[rows.length - 1];
  if (!last) return mark;
  const ids = rows.filter((r) => ms(r.at) === ms(last.at)).map((r) => r.id);
  return { t: last.at, ids: ms(last.at) === ms(mark.t) ? [...new Set([...mark.ids, ...ids])] : ids };
}

/**
 * What happened in one log since `cursor`. `cursor: null` is "start from now": no events, and the position of the
 * newest row (or of this moment, in an empty log).
 */
export async function eventsSince(
  source: Pick<EventSource, 'page'>,
  args: EventArgs,
  cursor: string | null,
  maxEvents = 100,
  now: () => Date = () => new Date(),
): Promise<EventResult> {
  if (cursor === null) {
    const { rows } = await source.page(args, null, null);
    const newest = rows[0];
    const mark: Watermark = newest
      ? { t: newest.at, ids: rows.filter((r) => ms(r.at) === ms(newest.at)).map((r) => r.id) }
      : { t: now().toISOString(), ids: [] };
    return { events: [], cursor: encodeCursor(mark), nextPollMs: NEXT_POLL_MS };
  }
  const mark = decodeCursor(cursor);
  if (!mark) throw new EventsError('invalidParams', 'The cursor is not one this server issued for this event type.');

  const newer: LogRow[] = [];
  let reached = false;
  let next: string | null = null;
  for (let page = 0; page < MAX_PAGES && !reached; page++) {
    const result = await source.page(args, mark.t, next);
    for (const row of result.rows) {
      if (ms(row.at) < ms(mark.t)) {
        reached = true;
        break;
      }
      if (ms(row.at) === ms(mark.t) && mark.ids.includes(row.id)) continue; // already delivered
      newer.push(row);
    }
    next = result.next;
    if (next === null) reached = true;
  }
  // Oldest first, and at most `maxEvents` of them: the rest waits for the next poll, from the cursor returned here.
  const ordered = newer.reverse();
  const out = ordered.slice(0, Math.max(1, maxEvents));
  return {
    events: out.map((row) => ({ eventId: row.id, timestamp: new Date(row.at).toISOString(), data: row.data })),
    cursor: encodeCursor(advance(mark, out)),
    nextPollMs: NEXT_POLL_MS,
    ...(reached ? {} : { truncated: true }),
    ...(ordered.length > out.length ? { hasMore: true } : {}),
  };
}

const ARGUMENTS_SCHEMA = fromJsonSchema<EventArgs>({
  type: 'object',
  properties: {
    platform: { type: 'string', maxLength: 40, description: 'Only events of this marketplace id (ebay, etsy…).' },
  },
  additionalProperties: false,
} as unknown as JsonSchemaType);

/**
 * The Events extension for one exchange. A new instance per request on purpose: the SDK keeps poll leases in the
 * instance, and this endpoint keeps nothing between requests (the cursor is the whole position).
 */
export function eventsExtension(principal: string | null): ServerExtension {
  const events = new EventsExtension({
    getPrincipal: () => principal,
    defaultNextPollMs: NEXT_POLL_MS,
    // Reported through the request's own error path; nothing here may write to the console of the api.
    onerror: () => {},
  });
  for (const source of EVENT_SOURCES) {
    events.registerEvent(source.name, {
      description: source.description,
      inputSchema: ARGUMENTS_SCHEMA,
      payloadSchema: fromJsonSchema<Record<string, unknown>>({
        type: 'object',
        properties: source.payload,
      } as unknown as JsonSchemaType),
      // Poll only (see the docblock): no long-lived stream, no webhook subscriptions.
      delivery: { push: false, webhook: false },
      check: async (ctx, args, cursor) => {
        if (!principal) throw new EventsError('forbidden', 'Sign in to read events.');
        try {
          return await eventsSince(source, args ?? {}, cursor, ctx.maxEvents);
        } catch (err) {
          const status = (err as { status?: unknown }).status;
          if (status === 401 || status === 403) {
            throw new EventsError(
              'forbidden',
              `This connection may not read ${source.name}: it needs ${source.scope}.`,
              {
                requiredScope: source.scope,
              },
            );
          }
          throw err;
        }
      },
    });
  }
  return events;
}
