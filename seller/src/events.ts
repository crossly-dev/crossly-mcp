/**
 * The MCP Events extension (`io.modelcontextprotocol/events`, SEP-3415) on the hosted endpoint: the event types and
 * POLL mode. `events/list` names the event types, `events/poll` returns what happened since the client's cursor.
 * Webhook delivery of the same events (`events/subscribe`) reads through this module too: events-webhooks.ts.
 *
 * ── NOTHING NEW IS RECORDED ──────────────────────────────────────────
 * Each event type is a read of a list the api already keeps, made AS THE CALLER through the same /v1 routes a tool
 * uses, so the token's scopes and the account's ownership apply on every poll. Each needs only a scope a default
 * connection holds:
 *
 *   crossly.sale.recorded          GET /v1/sales?since=             (sales:read)   ordered by detectedAt, id
 *   crossly.offer.received         GET /v1/offers/received          (inbox:read)   ordered by createdAt, id
 *   crossly.order.needs_shipping   GET /v1/orders?status=needs_fulfillment&sort=needsFulfillmentAt
 *                                                                    (orders:read)  ordered by needsFulfillmentAt, id
 *   crossly.publish.failed         GET /v1/listings/publish-tasks?state=failed&order=failedAt
 *                                                                    (listings:read) ordered by failedAt, id
 *
 * All four lists are ordered newest first by the time the thing HAPPENED as Crossly recorded it, then by id, which
 * is what makes a cursor sound: the cursor is that time for the newest row the client has seen (plus the ids at that
 * instant, for rows recorded in the same millisecond). For a sale, an offer and a failure that time is set once. An
 * order's is when it last ENTERED the ship queue: set when it is created there and again when a later change moves
 * it back in (a voided label, a layaway paid in full), so the event fires for both; an order already delivered for
 * an earlier entry is delivered again for the new one, under a new event id. A poll walks back from the newest
 * row until it meets the cursor and returns what it passed, oldest first. If the gap is longer than it walks
 * (MAX_PAGES pages), the poll says so with `truncated: true` and returns the newest part. The lists are paged by
 * offset, so a row recorded while a poll walks shifts the next page by one: a row met twice is delivered once.
 *
 * ── STATELESS ────────────────────────────────────────────────────────
 * A poll's position lives in the client's cursor and nowhere else. Nothing is kept per client, so either api
 * container answers any poll. `events/stream` is not offered: it needs a long-lived response. Webhook delivery
 * (`events/subscribe`) is offered where the host supplies a store and a sender (events-webhooks.ts): the hosted
 * endpoint does, the stdio server does not.
 *
 * ── WHAT IS DELIVERED ────────────────────────────────────────────────
 * A small payload: ids, the marketplace, a title, the time, and for a failed publish a reason code (one word, never
 * the marketplace's own error text). Enough to decide whether to look; the details are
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
  /** The row's id: what the cursor remembers at its instant. */
  id: string;
  /** The event's id when one row can be several events over time (an order entering the ship queue again). */
  eventId?: string;
  /** ISO creation time: the order of the log, and it never changes. */
  at: string;
  data: Record<string, unknown>;
}

/** One page of a log, newest first. `next`: how to ask for the page after it, or null on the last. */
export interface LogPage {
  rows: LogRow[];
  next: string | null;
}

export interface EventSource {
  name: string;
  description: string;
  /** The scope the log's route asks for, named in the `forbidden` error. */
  scope: string;
  payload: Record<string, unknown>;
  /** One page, newest first. `since`: rows created at or after it are enough. `next`: a previous page's `next`. */
  page(args: EventArgs, since: string | null, next: string | null): Promise<LogPage>;
}

export interface EventArgs {
  /** Only this marketplace. */
  platform?: string;
}

/** A reason code: one short lower_snake word. Anything else is not one and is never passed on. */
const REASON_CODE = /^[a-z][a-z_]{1,39}$/;

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const clean = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

/** `next` of an offset-paged list: the page after this one, or null when this one was not full. */
const nextPage = (page: number, rows: number): string | null => (rows >= PAGE_SIZE ? String(page + 1) : null);
const pageOf = (next: string | null): number => (next ? Number(next) : 1);
const listOf = (res: Record<string, unknown>): unknown[] => (Array.isArray(res.data) ? res.data : []);

/** A page of the sales list (`{ data }`, newest recorded first): one row per sale Crossly recorded. */
async function salesPage(args: EventArgs, since: string | null, next: string | null): Promise<LogPage> {
  const page = pageOf(next);
  const list = listOf(
    rec(
      await apiGet('/v1/sales', {
        limit: PAGE_SIZE,
        page,
        ...(args.platform ? { platform: args.platform } : {}),
        ...(since ? { since } : {}),
      }),
    ),
  );
  const rows: LogRow[] = [];
  for (const raw of list) {
    const row = rec(raw);
    const id = str(row.id);
    const at = str(row.detectedAt);
    if (!id || !at) continue;
    rows.push({
      id,
      at,
      data: clean({
        kind: 'sale',
        platform: str(row.platform),
        title: str(row.itemTitle),
        orderId: str(row.orderId),
        listingId: str(row.listingId),
      }),
    });
  }
  return { rows, next: nextPage(page, list.length) };
}

/** A page of the offers buyers made (`{ data }`, newest recorded first), on every marketplace. */
async function offersPage(args: EventArgs, since: string | null, next: string | null): Promise<LogPage> {
  const page = pageOf(next);
  const list = listOf(
    rec(
      await apiGet('/v1/offers/received', {
        limit: PAGE_SIZE,
        page,
        ...(args.platform ? { platform: args.platform } : {}),
        ...(since ? { createdSince: since } : {}),
      }),
    ),
  );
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
        kind: 'offer_received',
        platform: str(row.platform),
        title: str(row.title),
        listingId: str(row.listingId),
        occurredAt: str(row.receivedAt),
      }),
    });
  }
  return { rows, next: nextPage(page, list.length) };
}

const EVENT_BASE = {
  kind: { type: 'string', description: 'What happened: sale or offer_received.' },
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
    scope: 'sales:read',
    payload: EVENT_BASE,
    page: salesPage,
  },
  {
    name: 'crossly.offer.received',
    description:
      "A buyer made an offer on one of the seller's listings. Carries ids only: read the offer with the offer and " +
      'conversation tools, and answer it only when the seller asks.',
    scope: 'inbox:read',
    payload: EVENT_BASE,
    page: offersPage,
  },
  {
    name: 'crossly.order.needs_shipping',
    description:
      'An order is waiting to be shipped: a new order, or one that moved back to waiting (its label was voided, or ' +
      'it was paid in full). Carries ids only: read the address and the items with get_order.',
    scope: 'orders:read',
    payload: {
      orderId: { type: 'string', description: 'The Crossly order (get_order).' },
      orderNumber: { type: 'string', description: 'The number the buyer sees, when the order has one.' },
      platform: { type: 'string', description: 'The marketplace id the order came from.' },
      listingId: { type: 'string', description: 'The Crossly listing that sold, when it is known.' },
      title: { type: 'string', description: 'The title of the listing that sold, when it is known.' },
    },
    page: async (args, since, next) => {
      const page = pageOf(next);
      const list = listOf(
        rec(
          await apiGet('/v1/orders', {
            status: 'needs_fulfillment',
            sort: 'needsFulfillmentAt',
            limit: PAGE_SIZE,
            page,
            ...(args.platform ? { platform: args.platform } : {}),
            ...(since ? { needsFulfillmentSince: since } : {}),
          }),
        ),
      );
      const rows: LogRow[] = [];
      let ended = false;
      for (const raw of list) {
        const row = rec(raw);
        const id = str(row.id);
        const at = str(row.needsFulfillmentAt);
        // No entry time: an order from before the time was recorded. They sort last, so nothing newer follows.
        if (!at) {
          ended = true;
          break;
        }
        if (!id) continue;
        rows.push({
          id,
          at,
          // One order can enter the queue more than once: each entry is its own event.
          eventId: `${id}:${Date.parse(at)}`,
          data: clean({
            orderId: id,
            orderNumber: str(row.orderNumber),
            platform: str(row.platform),
            listingId: str(row.listingId),
            title: str(row.itemTitle),
          }),
        });
      }
      return { rows, next: ended ? null : nextPage(page, list.length) };
    },
  },
  {
    name: 'crossly.publish.failed',
    description:
      'Publishing a listing to a marketplace failed (a crosspost, an update, a delist or a relist). Carries the ' +
      'listing, the marketplace and a short reason code: read what was sent and the full explanation with the ' +
      'publish task tools, and retry only when the seller asks.',
    scope: 'listings:read',
    payload: {
      taskId: { type: 'string', description: 'The publish task that failed.' },
      listingId: { type: 'string', description: 'The Crossly listing (get_listing), when it is known.' },
      title: { type: 'string', description: "The listing's title." },
      platform: { type: 'string', description: 'The marketplace id it was being published to.' },
      action: { type: 'string', description: 'What was being done: crosspost, update, delist or relist.' },
      reason: {
        type: 'string',
        description:
          'Why, as one word: plan_limit, shop_limit, listings_paused, verification_required, reconnect_required, ' +
          'not_permitted, rate_limited, not_found, already_listed, invalid_details, unreachable, ' +
          'marketplace_unavailable or unknown.',
      },
    },
    page: async (args, since, next) => {
      const res = rec(
        await apiGet('/v1/listings/publish-tasks', {
          state: 'failed',
          order: 'failedAt',
          limit: PAGE_SIZE,
          ...(args.platform ? { platform: args.platform } : {}),
          ...(since ? { failedSince: since } : {}),
          ...(next ? { cursor: next } : {}),
        }),
      );
      const rows: LogRow[] = [];
      for (const raw of listOf(res)) {
        const row = rec(raw);
        const id = str(row.id);
        const at = str(row.failedAt);
        if (!id || !at) continue;
        const reason = str(rec(row.failure).reason);
        rows.push({
          id,
          at,
          data: clean({
            taskId: id,
            listingId: str(row.listingId),
            title: str(row.title),
            platform: str(row.platform),
            action: str(row.verb),
            // The code only, and only when it is one: never the marketplace's own error text.
            reason: reason && REASON_CODE.test(reason) ? reason : 'unknown',
          }),
        });
      }
      return { rows, next: str(rec(res.meta).nextCursor) };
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

/** What a walk of one log found since a cursor: the rows to deliver (oldest first) and the position after each. */
interface Walk {
  rows: LogRow[];
  /** `cursors[i]`: the position once `rows[i]` is delivered. */
  cursors: string[];
  /** The position after all of `rows` (the cursor given back when there are none). */
  cursor: string;
  truncated: boolean;
  hasMore: boolean;
}

/**
 * Walk one log back from its newest row to `cursor`. `cursor: null` is "start from now": no rows, and the position
 * of the newest row (or of this moment, in an empty log).
 */
async function walkSince(
  source: Pick<EventSource, 'page'>,
  args: EventArgs,
  cursor: string | null,
  maxEvents: number,
  now: () => Date,
): Promise<Walk> {
  if (cursor === null) {
    const { rows } = await source.page(args, null, null);
    const newest = rows[0];
    const mark: Watermark = newest
      ? { t: newest.at, ids: rows.filter((r) => ms(r.at) === ms(newest.at)).map((r) => r.id) }
      : { t: now().toISOString(), ids: [] };
    return { rows: [], cursors: [], cursor: encodeCursor(mark), truncated: false, hasMore: false };
  }
  const mark = decodeCursor(cursor);
  if (!mark) throw new EventsError('invalidParams', 'The cursor is not one this server issued for this event type.');

  const newer: LogRow[] = [];
  // A row recorded while this poll walks pushes the next offset page down by one, so a row can come back twice.
  const met = new Set<string>();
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
      if (met.has(row.id)) continue;
      met.add(row.id);
      newer.push(row);
    }
    next = result.next;
    if (next === null) reached = true;
  }
  // Oldest first, and at most `maxEvents` of them: the rest waits for the next poll, from the cursor returned here.
  const ordered = newer.reverse();
  const out = ordered.slice(0, Math.max(1, maxEvents));
  const cursors: string[] = [];
  let at = mark;
  for (const row of out) {
    at = advance(at, [row]);
    cursors.push(encodeCursor(at));
  }
  return { rows: out, cursors, cursor: encodeCursor(at), truncated: !reached, hasMore: ordered.length > out.length };
}

const occurrence = (row: LogRow) => ({
  eventId: row.eventId ?? row.id,
  timestamp: new Date(row.at).toISOString(),
  data: row.data,
});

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
  const walk = await walkSince(source, args, cursor, maxEvents, now);
  return {
    events: walk.rows.map(occurrence),
    cursor: walk.cursor,
    nextPollMs: NEXT_POLL_MS,
    ...(walk.truncated ? { truncated: true } : {}),
    ...(walk.hasMore ? { hasMore: true } : {}),
  };
}

/** One event as a webhook delivers it: the occurrence, and the subscription's position once it is delivered. */
export interface EventDelivery {
  eventId: string;
  timestamp: string;
  data: Record<string, unknown>;
  cursor: string;
}

/**
 * The same read as a poll, for webhook delivery (events-webhooks.ts): the events since `cursor` with the position
 * after EACH, so a delivery can carry its own `cursor` and the sender can stop after any of them.
 */
export async function deliveriesSince(
  source: Pick<EventSource, 'page'>,
  args: EventArgs,
  cursor: string | null,
  maxEvents = 100,
  now: () => Date = () => new Date(),
): Promise<{ events: EventDelivery[]; cursor: string; truncated: boolean; hasMore: boolean }> {
  const walk = await walkSince(source, args, cursor, maxEvents, now);
  return {
    events: walk.rows.map((row, i) => ({ ...occurrence(row), cursor: walk.cursors[i]! })),
    cursor: walk.cursor,
    truncated: walk.truncated,
    hasMore: walk.hasMore,
  };
}

/** An event type by name (its list, its scope), or undefined. */
export function eventSource(name: string): EventSource | undefined {
  return EVENT_SOURCES.find((source) => source.name === name);
}

/** The `forbidden` error of a read the token's scopes do not allow, naming the scope; null for any other failure. */
export function scopeRefusal(source: Pick<EventSource, 'name' | 'scope'>, err: unknown): EventsError | null {
  const status = (err as { status?: unknown } | null)?.status;
  if (status !== 401 && status !== 403) return null;
  return new EventsError('forbidden', `This connection may not read ${source.name}: it needs ${source.scope}.`, {
    requiredScope: source.scope,
  });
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
      // No long-lived stream. Webhook subscriptions are not the SDK's to hold here (it would deliver from this
      // process's memory): events-webhooks.ts answers events/subscribe when the host supplies a store.
      delivery: { push: false, webhook: false },
      check: async (ctx, args, cursor) => {
        if (!principal) throw new EventsError('forbidden', 'Sign in to read events.');
        try {
          return await eventsSince(source, args ?? {}, cursor, ctx.maxEvents);
        } catch (err) {
          throw scopeRefusal(source, err) ?? err;
        }
      },
    });
  }
  return events;
}
