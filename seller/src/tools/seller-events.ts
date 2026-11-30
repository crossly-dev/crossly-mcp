import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Seller events — the seller's own events (launches, sales, live shows,
 * drops, meetups, pop-ups, workshops, parties) with RSVPs; and the buyer side.
 * Backed by /v1/events* and /v1/buyer/events*.
 */
const enc = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${name} is required`);
  return encodeURIComponent(v);
};
// Paths below interpolate these (no quotes inside the template) so the v1 parity scanner reads them whole.
const idOf = (a: Record<string, unknown>) => enc(a.id, 'id');
const slugOf = (a: Record<string, unknown>) => enc(a.slug, 'slug');

const EVENT_FIELDS = {
  kind: { type: 'string', enum: ['launch', 'sale', 'live_show', 'drop', 'meetup', 'pop_up', 'workshop', 'party', 'other'], description: 'What kind of event it is.' },
  title: { type: 'string', description: 'Event title, up to 120 characters.' },
  description: { type: ['string', 'null'], description: 'What happens at the event (up to 5000 characters).' },
  coverImageUrl: { type: ['string', 'null'], description: 'Cover image URL.' },
  startsAt: { type: 'string', description: 'Start, ISO 8601 with offset (2026-11-01T18:00:00Z).' },
  endsAt: { type: ['string', 'null'], description: 'End, ISO 8601; after the start, at most 31 days later. Null = a day after the start.' },
  locationType: { type: 'string', enum: ['online', 'in_person', 'world'], description: 'Where it happens: online, in person, or in Crossly World.' },
  locationText: { type: ['string', 'null'], description: 'The address or place name (in person / world).' },
  locationUrl: { type: ['string', 'null'], description: 'A link for an online event or a map link.' },
  rsvpEnabled: { type: 'boolean', description: 'Whether buyers can RSVP. Default true.' },
  capacity: { type: ['integer', 'null'], description: 'Max "going" RSVPs; null = unlimited.' },
  listingIds: { type: 'array', items: { type: 'string' }, description: 'platform_listing ids of YOUR Crossly listings shown on the event page (max 60).' },
  liveStreamId: { type: ['string', 'null'], description: 'Id of one of your live shows to link.' },
  dropRef: { type: ['object', 'null'], description: "A drop to link: { type: 'brand' | 'line', id }." },
  discountCodeId: { type: ['string', 'null'], description: 'Id of one of your discount codes; its CODE is shown on the event page as the promo.' },
  featureOnStorefront: { type: 'boolean', description: 'Show it in the Upcoming events strip on your storefront. Default true.' },
  notifyFollowers: { type: 'boolean', description: 'Notify your followers once when it is published.' },
} as const;

const ID = { id: { type: 'string', description: 'The event id.' } } as const;
const SLUG = { slug: { type: 'string', description: 'The event slug (from its /shop/events/<slug> link).' } } as const;

export const sellerEventTools: ToolDef[] = [
  {
    name: 'list_seller_events',
    operation: 'listEvents',
    description: "List the seller's own events with status (draft/published/cancelled), phase (upcoming/live/ended) and going/interested RSVP counts.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/events'),
  },
  {
    name: 'create_seller_event',
    operation: 'createEvent',
    description: 'Create an event. It is a draft unless publish is true. Linked listings, live show, drop and discount code must all belong to the seller. Returns the event with its slug; the public page is /shop/events/<slug>.',
    inputSchema: {
      type: 'object',
      properties: { ...EVENT_FIELDS, publish: { type: 'boolean', description: 'Publish immediately instead of saving a draft.' }, ...IDEMPOTENCY_PROP },
      required: ['kind', 'title', 'startsAt'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/events', body, idempotencyKey);
    },
  },
  {
    name: 'get_seller_event',
    operation: 'getEvent',
    description: 'Read one of the seller’s events.',
    inputSchema: { type: 'object', properties: { ...ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/events/${idOf(args)}`),
  },
  {
    name: 'update_seller_event',
    operation: 'updateEvent',
    description: 'Edit an event. Omitted fields stay as they are; null clears a field. A cancelled event cannot be edited.',
    inputSchema: { type: 'object', properties: { ...ID, ...EVENT_FIELDS, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      const eventId = idOf({ id });
      return apiPatch(`/v1/events/${eventId}`, body, idempotencyKey);
    },
  },
  {
    name: 'cancel_seller_event',
    operation: 'deleteEvent',
    description: 'Delete a draft event, or cancel a published one (its page then says it was called off; RSVPs are kept).',
    inputSchema: { type: 'object', properties: { ...ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/events/${idOf(args)}`),
  },
  {
    name: 'publish_seller_event',
    operation: 'createEventPublish',
    description: 'Publish an event: its page goes live, it appears on /shop/events and (if featured) the storefront, and with notifyFollowers the seller’s followers are notified once.',
    inputSchema: { type: 'object', properties: { ...ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/events/${idOf(args)}/publish`, {}),
  },
  {
    name: 'list_seller_event_attendees',
    operation: 'listEventAttendees',
    description: 'Who RSVPd to an event: display name, avatar, going or interested, and when. No contact details.',
    inputSchema: { type: 'object', properties: { ...ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/events/${idOf(args)}/attendees`),
  },
  {
    name: 'get_seller_event_analytics',
    operation: 'getEventAnalytic',
    description: 'An event’s numbers: views, going/interested RSVPs, RSVP rate, and what its linked listings sold on Crossly during it (orders, units, revenueCents in integer CENTS).',
    inputSchema: { type: 'object', properties: { ...ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/events/${idOf(args)}/analytics`),
  },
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
