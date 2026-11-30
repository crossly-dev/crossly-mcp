import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Seller events, the buyer side: browse sellers' events (launches, sales, live
 * shows, drops, meetups, pop-ups, workshops, parties) and RSVP. Backed by
 * /v1/buyer/events*; the seller's own events stay in the seller MCP server.
 */
const enc = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${name} is required`);
  return encodeURIComponent(v);
};
const slugOf = (a: Record<string, unknown>) => enc(a.slug, 'slug');
const SLUG = { slug: { type: 'string', description: 'The event slug (from its /shop/events/<slug> link).' } } as const;

export const eventTools: ToolDef[] = [
  // ── Buyer ──────────────────────────────────────────────────────────
  {
    name: 'list_events',
    description: 'Buyer: upcoming and live seller events across Crossly, soonest first.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/events'),
  },
  {
    name: 'get_event',
    description: 'Buyer: a seller event — schedule, location, host, linked listings (priceCents in integer CENTS), live show, promo code, RSVP counts and your own RSVP.',
    inputSchema: { type: 'object', properties: { ...SLUG }, required: ['slug'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/buyer/events/${slugOf(args)}`),
  },
  {
    name: 'rsvp_event',
    description: 'Buyer: RSVP to a seller event. going counts against the event capacity; interested does not.',
    inputSchema: {
      type: 'object',
      properties: { ...SLUG, status: { type: 'string', enum: ['going', 'interested'], description: 'going (default) or interested.' } },
      required: ['slug'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/buyer/events/${slugOf(args)}/rsvp`, { status: args.status ?? 'going' }),
  },
  {
    name: 'cancel_event_rsvp',
    description: 'Buyer: take back your RSVP to a seller event.',
    inputSchema: { type: 'object', properties: { ...SLUG }, required: ['slug'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/buyer/events/${slugOf(args)}/rsvp`),
  },
];
