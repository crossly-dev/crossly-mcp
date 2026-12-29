/**
 * Webhook delivery for the Events extension: `events/subscribe` and `events/unsubscribe` (SEP-3415, revision
 * 2026-07-28), and `delivery: ["poll", "webhook"]` in `events/list`.
 *
 * ── WHY NOT THE SDK'S OWN WEBHOOK ENGINE ─────────────────────────────
 * The SDK can hold webhook subscriptions itself, but it delivers from the process that created them: timers in
 * memory that call each event's `check`. Here every request gets a new server that lives for one POST, two api
 * containers answer, and a check reads the api AS THE CALLER, whose token is gone when the POST ends. So the SDK's
 * extension stays poll-only (events.ts) and this module answers the two methods itself, in front of it
 * (`Protocol.use`), handing storage and sending to the HOST:
 *
 *   this module (packages/mcp)   the wire: params, the spec's errors, the subscription id, the start cursor
 *   the host (the api)           the store, endpoint verification, the SSRF guard, signing, the delivery queue
 *
 * Without a host (the stdio server, a test) nothing here answers: the SDK refuses the methods as unsupported and
 * `events/list` says poll only, exactly as before.
 *
 * ── AUTHORIZATION ────────────────────────────────────────────────────
 * A subscription is allowed by the SAME read that a poll of that event makes: before anything is stored, the event's
 * list is read once as the caller (it also gives the "start from now" position). A token without the event's scope
 * is refused with the same `forbidden` error naming it; nothing asks for a webhook scope.
 *
 * The subscription key is (principal, delivery.url, name, arguments), as the spec says; the id is derived from it
 * and is never accepted as input, so one account cannot name another's subscription.
 */
import { createHash } from 'node:crypto';

import type { McpServer } from '@modelcontextprotocol/server';
import { EventsError } from '@modelcontextprotocol/server/ext/events';

import { decodeCursor, type EventArgs, eventSource, type EventSource, eventsSince, scopeRefusal } from './events.js';

export { EventsError } from '@modelcontextprotocol/server/ext/events';
export { runWithClient } from './api.js';
export {
  decodeCursor,
  deliveriesSince,
  encodeCursor,
  type EventDelivery,
  eventSource,
  EVENT_SOURCES,
  scopeRefusal,
} from './events.js';

/** What the host is asked to store (and verify) for one subscribe call. */
export interface WebhookSubscribeRequest {
  /** The account the request acts as (the exchange's principal). */
  principal: string;
  /** The event type and the scope its list needs (already proven by a read as the caller). */
  name: string;
  scope: string;
  arguments: Record<string, unknown>;
  url: string;
  /** The client's Standard Webhooks secret, `whsec_…` (already checked for shape). */
  secret: string;
  /** The client's suggestion: absent = the host's default, null = as long as the host grants. */
  ttlMs: number | null | undefined;
  /** Where delivery starts for a NEW subscription: the client's cursor, else the list's position right now. */
  cursor: string;
}

export interface WebhookSubscribeOutcome {
  id: string;
  /** ISO 8601: subscribe again before it. */
  refreshBefore: string;
  /** The position delivery continues from (a refreshed subscription keeps its own). */
  cursor: string;
  /** Present on a refresh. */
  deliveryStatus?: { active: boolean; lastDeliveryAt?: string | null; lastError?: string | null };
}

/** The host's side. Each method may throw an EventsError (limit reached, endpoint verification failed…). */
export interface EventWebhooksHost {
  subscribe(request: WebhookSubscribeRequest): Promise<WebhookSubscribeOutcome>;
  /** False when the caller holds no such subscription. */
  unsubscribe(request: { principal: string; name: string; arguments: Record<string, unknown>; url: string }): Promise<boolean>;
}

let host: EventWebhooksHost | null = null;

/** Supply (or with null, remove) the host. Set once by the process that serves the hosted endpoint. */
export function setEventWebhooksHost(next: EventWebhooksHost | null): void {
  host = next;
}

export const MAX_CALLBACK_URL_LENGTH = 2048;
const MAX_ARGUMENTS_LENGTH = 4096;
const WHSEC = /^whsec_((?:[\d+/A-Za-z]{4})*(?:[\d+/A-Za-z]{2}==|[\d+/A-Za-z]{3}=)?)$/;

/** JSON with object keys sorted at every level: the form two equal `arguments` share. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * The subscription id: deterministic over the spec's key, stable across refreshes and restarts. `owner` is the
 * host's own name for who subscribed (the person and the client), so two clients of one account never share an id.
 */
export function subscriptionIdOf(owner: string, url: string, name: string, args: Record<string, unknown>): string {
  const digest = createHash('sha256').update(canonicalJson([owner, url, name, args])).digest('base64url');
  return `sub_${digest.slice(0, 22)}`;
}

const invalid = (message: string): EventsError => new EventsError('invalidParams', message);
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** `whsec_` + base64 of 24 to 64 bytes. */
export function isStandardWebhookSecret(secret: unknown): secret is string {
  if (typeof secret !== 'string') return false;
  const match = WHSEC.exec(secret);
  if (!match?.[1]) return false;
  const bytes = Buffer.from(match[1], 'base64').length;
  return bytes >= 24 && bytes <= 64;
}

interface Target {
  source: EventSource;
  args: EventArgs & Record<string, unknown>;
  url: string;
}

/** The parts every webhook method names: the event type, its arguments, the callback URL. */
function targetOf(params: Record<string, unknown>): Target {
  const name = params.name;
  if (typeof name !== 'string' || !name) throw invalid('name is required: the event type to subscribe to.');
  const source = eventSource(name);
  if (!source) throw new EventsError('notFound', `Unknown event type: ${name.slice(0, 80)}`, { kind: 'event' });

  const args = params.arguments ?? {};
  if (!isObject(args)) throw invalid('arguments must be an object.');
  if (canonicalJson(args).length > MAX_ARGUMENTS_LENGTH) throw invalid('arguments is too long.');
  for (const [key, value] of Object.entries(args)) {
    // The events' input schema (events.ts ARGUMENTS_SCHEMA): `platform`, and nothing else.
    if (key !== 'platform') throw invalid(`Unknown argument: ${key.slice(0, 40)}. The only argument is platform.`);
    if (typeof value !== 'string' || !value || value.length > 40) throw invalid('platform must be a marketplace id.');
  }

  const delivery = params.delivery;
  if (!isObject(delivery)) throw invalid('delivery is required: { mode: "webhook", url, secret }.');
  if (delivery.mode !== undefined && delivery.mode !== 'webhook') throw invalid('delivery.mode must be "webhook".');
  const url = delivery.url;
  if (typeof url !== 'string' || !url) throw invalid('delivery.url is required.');
  if (url.length > MAX_CALLBACK_URL_LENGTH) {
    throw invalid(`delivery.url must be at most ${MAX_CALLBACK_URL_LENGTH} characters.`);
  }
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null; // not a URL: refused below with the same sentence
  }
  if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw invalid('delivery.url must be an absolute https URL without credentials in it.');
  }
  return { source, args: args as Target['args'], url };
}

async function subscribe(
  to: EventWebhooksHost,
  principal: string | null,
  params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!principal) throw new EventsError('forbidden', 'Sign in to subscribe to events.');
  const { source, args, url } = targetOf(params);
  const secret = (params.delivery as Record<string, unknown>).secret;
  if (!isStandardWebhookSecret(secret)) {
    throw invalid('delivery.secret must be whsec_ followed by the base64 of 24 to 64 random bytes.');
  }
  const ttlMs = params.ttlMs;
  if (ttlMs !== undefined && ttlMs !== null && (typeof ttlMs !== 'number' || !Number.isFinite(ttlMs) || ttlMs <= 0)) {
    throw invalid('ttlMs must be a positive number of milliseconds, or null.');
  }
  const given = params.cursor ?? null;
  if (given !== null && (typeof given !== 'string' || !decodeCursor(given))) {
    throw invalid('The cursor is not one this server issued for this event type.');
  }

  // The poll's own read, as the caller: it is what authorizes the subscription (the event's scope, on the route
  // itself), and it gives the position "now" a subscription without a cursor starts from.
  let start: string;
  try {
    start = (await eventsSince(source, args, null)).cursor!;
  } catch (err) {
    throw scopeRefusal(source, err) ?? err;
  }

  const out = await to.subscribe({
    principal,
    name: source.name,
    scope: source.scope,
    arguments: args,
    url,
    secret,
    ttlMs: ttlMs as number | null | undefined,
    cursor: (given as string | null) ?? start,
  });
  return {
    resultType: 'complete',
    id: out.id,
    refreshBefore: out.refreshBefore,
    cursor: out.cursor,
    truncated: false,
    ...(out.deliveryStatus ? { deliveryStatus: out.deliveryStatus } : {}),
  };
}

async function unsubscribe(
  to: EventWebhooksHost,
  principal: string | null,
  params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!principal) throw new EventsError('forbidden', 'Sign in to manage event subscriptions.');
  const { source, args, url } = targetOf(params);
  const removed = await to.unsubscribe({ principal, name: source.name, arguments: args, url });
  if (!removed) throw new EventsError('notFound', 'Subscription not found', { kind: 'subscription' });
  return { resultType: 'complete' };
}

/**
 * Answer the webhook methods on one exchange's server, when a host is set. Installed with `Protocol.use`, so the
 * revision's own checks (header and body agree, the request's size) have already run; the methods never reach the
 * SDK's refusal.
 */
export function installEventWebhooks(mcp: McpServer, principal: string | null): void {
  const to = host;
  if (!to) return;
  const paramsOf = (request: { params?: unknown }): Record<string, unknown> => (isObject(request.params) ? request.params : {});
  mcp.server.use('events/subscribe', (request) => subscribe(to, principal, paramsOf(request)) as never);
  mcp.server.use('events/unsubscribe', (request) => unsubscribe(to, principal, paramsOf(request)) as never);
  // Every event type here can be delivered by webhook: say so where clients look for it.
  mcp.server.use('events/list', async (request, ctx, next) => {
    const result = (await next(request, ctx)) as { events?: Array<{ name?: unknown; delivery?: unknown }> };
    for (const event of result.events ?? []) {
      if (typeof event.name !== 'string' || !eventSource(event.name) || !Array.isArray(event.delivery)) continue;
      if (!event.delivery.includes('webhook')) event.delivery = [...event.delivery, 'webhook'];
    }
    return result as never;
  });
}
