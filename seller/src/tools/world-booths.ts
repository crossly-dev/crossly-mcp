import { apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Worlds stall counters, venues and full conventions (spec WD4), over
 * /v1 (routes/v1/write/world-stalls-conventions.ts). Money tools (create a
 * convention, cancel a rental, pay a booth fee) need a full-access token and
 * an idempotencyKey you reuse on retries.
 */
const ID = { type: 'string', format: 'uuid' } as const;
const KEY = { type: 'string', minLength: 8, maxLength: 128, description: 'Idempotency key; reuse it on retries.' } as const;
const enc = encodeURIComponent;
const YMD = (what: string) => ({ type: 'string', description: `${what}, YYYY-MM-DD.` }) as const;
const CONV = { ...ID, description: 'The convention id.' } as const;
const EXHIBITOR = { ...ID, description: 'The exhibitor id: one seller’s place at this convention (from manage_world_convention).' } as const;
const VENUE = { ...ID, description: 'The Convention Center hall (venue) id, from list_world_venues.' } as const;
const RAIL = {
  type: 'string',
  enum: ['cash', 'cbx'],
  description: 'How to pay: cash = card, charged in USD; cbx = your CBX balance. Only rails the Worlds switch has on are accepted.',
} as const;
const one = (props: Record<string, unknown>, required: string[]) =>
  ({ type: 'object', properties: props, required, additionalProperties: false }) as const;

type A = Record<string, unknown>;
const s = (a: A, k: string) => String(a[k]);

export const worldBoothTools: ToolDef[] = [
  {
    name: 'get_street_aerial',
    operation: 'getStallStreetAerial',
    description: 'A street from above for booking a stall: every spot with its owner, booth size, counter capacity and price, the street events, and who is booked each date.',
    inputSchema: one({ slug: { type: 'string', description: 'The street slug, e.g. main-street.' }, from: { type: 'string', description: 'YYYY-MM-DD.' }, days: { type: 'integer', minimum: 1, maximum: 28, description: 'How many days from `from` to show bookings for, 1 to 28.' } }, ['slug']),
    handler: (args) => {
      const a = args as A;
      return apiGet(`/v1/stalls/streets/${enc(s(a, 'slug'))}/aerial`, { from: a.from, days: a.days });
    },
  },
  {
    name: 'search_counter_listings',
    operation: 'listStallListingSearch',
    description: 'Search ANY of your live Crossly listings to put on a stall counter or convention booth (the counter shows the ones you pick, up to its capacity).',
    inputSchema: one(
      {
        q: { type: 'string', maxLength: 80, description: 'Words to match in the listing title.' },
        category: { type: 'string', description: 'A Crossly category slug to narrow to.' },
        min: { type: 'integer', minimum: 0, description: 'Lowest price in CENTS.' },
        max: { type: 'integer', minimum: 0, description: 'Highest price in CENTS.' },
        street: { type: 'string', description: 'Mark what this street’s terms allow.' },
        limit: { type: 'integer', minimum: 1, maximum: 40, description: 'Page size, 1 to 40.' },
        offset: { type: 'integer', minimum: 0, description: 'How many results to skip (paging).' },
      },
      [],
    ),
    handler: (args) => apiGet('/v1/stalls/listing-search', args as A),
  },
  {
    name: 'get_stall_counter',
    operation: 'getStallBookingCounter',
    description: 'A stall booking’s counter: the listings you picked, in order, its booth kind and capacity.',
    inputSchema: one({ bookingId: { ...ID, description: 'The stall booking id.' } }, ['bookingId']),
    handler: (args) => apiGet(`/v1/stalls/bookings/${enc(s(args as A, 'bookingId'))}/counter`),
  },
  {
    name: 'list_world_venues',
    operation: 'listWorldVenues',
    description: 'The Convention Center halls for rent: size, floor, booths, price per day, and the days taken between from and to.',
    inputSchema: one({ from: YMD('First day to show taken dates for'), to: YMD('Last day to show taken dates for') }, []),
    handler: (args) => apiGet('/v1/world/venues', args as A),
  },
  {
    name: 'quote_world_venue',
    operation: 'getWorldVenueQuote',
    description: 'What a Convention Center hall costs for those days (inclusive), the full-refund date, and whether it is free.',
    inputSchema: one({ venueId: VENUE, startsOn: YMD('First day of the rental'), endsOn: YMD('Last day of the rental (inclusive)') }, ['venueId', 'startsOn', 'endsOn']),
    handler: (args) => {
      const a = args as A;
      return apiGet(`/v1/world/venues/${enc(s(a, 'venueId'))}/quote`, { startsOn: a.startsOn, endsOn: a.endsOn });
    },
  },
  {
    name: 'create_full_world_convention',
    operation: 'createWorldConventionFull',
    description:
      'Create a convention in full: rent a venue for days (paid now on rail cash or cbx), hours, theme, booth tiers (name, size small|medium|large, priceCents, count), application or open booking, revenue share, seller limits, promotion. Needs an idempotencyKey.',
    inputSchema: one(
      {
        title: { type: 'string', minLength: 2, maxLength: 120, description: 'The convention’s public name.' },
        description: { type: 'string', maxLength: 2000, description: 'What the convention is about, shown to buyers and sellers.' },
        theme: {
          type: 'string',
          enum: ['classic', 'neon', 'gallery', 'market_hall', 'arcade', 'garden'],
          description: 'The hall’s look: classic expo (default), neon night, white gallery, market hall, arcade or garden pavilion.',
        },
        categorySlug: { type: 'string', maxLength: 40, description: 'The market category the convention is about, as a slug; omit for none.' },
        venueId: VENUE,
        startsOn: YMD('First day'),
        endsOn: YMD('Last day (inclusive, on or after startsOn)'),
        opensHour: { type: 'integer', minimum: 0, maximum: 23, description: 'Hour doors open each day, 0-23 in the convention’s timezone (default 10).' },
        closesHour: { type: 'integer', minimum: 1, maximum: 24, description: 'Hour doors close each day, 1-24, after opensHour (default 18).' },
        timezone: { type: 'string', description: 'IANA timezone for the opening hours, e.g. America/New_York (the default).' },
        rail: { ...RAIL, description: `${RAIL.description} Pays the venue rent now.` },
        tiers: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          description: 'Booth tiers sellers choose from (1 to 8).',
          items: one(
            {
              name: { type: 'string', description: 'The tier name sellers see, e.g. Corner booth.' },
              size: { type: 'string', enum: ['small', 'medium', 'large'], description: 'Booth size: small, medium or large; sets the footprint and how many listings it shows.' },
              priceCents: { type: 'integer', minimum: 0, description: 'The booth fee a seller pays you, in CENTS (0 = free).' },
              count: { type: 'integer', minimum: 1, description: 'How many booths of this tier the hall has.' },
              perks: { type: 'array', items: { type: 'string' }, description: 'Short perk lines shown with the tier.' },
            },
            ['name', 'size', 'priceCents', 'count'],
          ),
        },
        bookingMode: {
          type: 'string',
          enum: ['application', 'open'],
          description: 'application (default) = sellers apply and you approve each one; open = the first sellers to book get a booth.',
        },
        revenueShareBps: {
          type: 'integer',
          minimum: 0,
          maximum: 5000,
          description: 'Your share of exhibitors’ convention sales, in basis points (100 = 1 percent, max 50%); 0 = booth fees only.',
        },
        sellerLimits: {
          type: 'object',
          description: '{ maxSellers (1-400, or null = no cap), perSellerBooths (1-10, default 1), categories (up to 12 category slugs exhibitors must sell in; empty = any) }.',
        },
        promotion: {
          type: 'object',
          description: '{ adsCampaignId (uuid of a Hub > Ads campaign promoting it, or null), brandingEvent (list it in Branding > Events, default true), featuredRequested (ask Crossly to feature it, default false) }.',
        },
        idempotencyKey: KEY,
      },
      ['title', 'venueId', 'startsOn', 'endsOn', 'rail', 'tiers', 'idempotencyKey'],
    ),
    handler: (args) => {
      const { idempotencyKey, ...body } = args as A;
      return apiPost('/v1/world/conventions/full', body, String(idempotencyKey));
    },
  },
  {
    name: 'cancel_world_venue',
    operation: 'createWorldVenueBookingCancel',
    description: 'Cancel a Convention Center rental: the whole rent back until 7 days before the first day, nothing after. Needs an idempotencyKey.',
    inputSchema: one({ venueBookingId: { ...ID, description: 'The venue rental (booking) id to cancel.' }, idempotencyKey: KEY }, ['venueBookingId', 'idempotencyKey']),
    handler: (args) => {
      const a = args as A;
      return apiPost(`/v1/world/venue-bookings/${enc(s(a, 'venueBookingId'))}/cancel`, {}, s(a, 'idempotencyKey'));
    },
  },
  {
    name: 'manage_world_convention',
    operation: 'getWorldConventionManage',
    description: 'A convention you organise: settings, booth tiers, every seller (status, booth, fee, paid, checked in) and the venue.',
    inputSchema: one({ id: CONV }, ['id']),
    handler: (args) => apiGet(`/v1/world/conventions/${enc(s(args as A, 'id'))}/manage`),
  },
  {
    name: 'get_world_convention_status_page',
    operation: 'getWorldConventionStatusPage',
    description: 'A convention’s status page: sellers, booths filled per tier, walk-ins, sales of brought listings, booth fees paid and owed.',
    inputSchema: one({ id: CONV }, ['id']),
    handler: (args) => apiGet(`/v1/world/conventions/${enc(s(args as A, 'id'))}/status-page`),
  },
  {
    name: 'decide_world_convention_seller',
    operation: 'createWorldConventionSellerDecide',
    description: 'Approve (terms frozen, a booth assigned) or decline a seller’s application at a convention you organise.',
    inputSchema: one({ id: CONV, exhibitorId: EXHIBITOR, decision: { type: 'string', enum: ['approve', 'decline'], description: 'approve = accept the seller (terms frozen, a booth assigned); decline = turn the application down.' } }, ['id', 'exhibitorId', 'decision']),
    handler: (args) => {
      const { id, ...body } = args as A;
      return apiPost(`/v1/world/conventions/${enc(String(id))}/sellers/decide`, body);
    },
  },
  {
    name: 'assign_world_convention_booth',
    operation: 'createWorldConventionSellerAssign',
    description: 'Move an accepted seller to another booth of their tier (swaps with whoever holds it).',
    inputSchema: one({ id: CONV, exhibitorId: EXHIBITOR, boothKey: { type: 'string', maxLength: 40, description: 'The booth to move them to: its key in the hall design (get_world_convention_hall), within their tier.' } }, ['id', 'exhibitorId', 'boothKey']),
    handler: (args) => {
      const { id, ...body } = args as A;
      return apiPost(`/v1/world/conventions/${enc(String(id))}/sellers/assign`, body);
    },
  },
  {
    name: 'check_in_world_convention',
    operation: 'createWorldConventionCheckIn',
    description: 'Check an exhibitor in (organiser: pass exhibitorId), or check yourself in (no exhibitorId), on a convention day.',
    inputSchema: one({ id: CONV, exhibitorId: { ...EXHIBITOR, description: 'Organiser only: the exhibitor to check in. Omit to check yourself in.' } }, ['id']),
    handler: (args) => {
      const { id, ...body } = args as A;
      return apiPost(`/v1/world/conventions/${enc(String(id))}/check-in`, body);
    },
  },
  {
    name: 'get_world_convention_hall',
    operation: 'getWorldConventionHall',
    description: 'A convention hall design you organise: booths, stage, signs, entrance, kiosk, its version and any problems.',
    inputSchema: one({ id: CONV }, ['id']),
    handler: (args) => apiGet(`/v1/world/conventions/${enc(s(args as A, 'id'))}/hall`),
  },
  {
    name: 'save_world_convention_hall',
    operation: 'updateWorldConventionHall',
    description: 'Save a convention hall design: { doc (target convention_hall), expectedVersion }. Refused on overlaps, narrow aisles, too many booths, or removing a booth a seller holds.',
    inputSchema: one({ id: CONV, doc: { type: 'object', description: 'The hall design document (target convention_hall): booths, stage, signs, entrance, kiosk.' }, expectedVersion: { type: 'integer', minimum: 0, description: 'The version you last read (get_world_convention_hall); a newer saved version refuses the save.' } }, ['id', 'doc', 'expectedVersion']),
    handler: (args) => {
      const { id, ...body } = args as A;
      return apiPut(`/v1/world/conventions/${enc(String(id))}/hall`, body);
    },
  },
  {
    name: 'apply_world_convention_booth',
    operation: 'createWorldConventionBoothApply',
    description: 'Apply for a booth tier at a convention (or book it at once when the convention takes open booking).',
    inputSchema: one({ id: CONV, tierId: { ...ID, description: 'The booth tier id (get_world_convention_exhibit).' }, note: { type: 'string', maxLength: 1000, description: 'A note to the organiser with your application.' }, categories: { type: 'array', items: { type: 'string' }, description: 'Category slugs you will sell in (checked against the convention’s seller limits).' } }, ['id', 'tierId']),
    handler: (args) => {
      const { id, ...body } = args as A;
      return apiPost(`/v1/world/conventions/${enc(String(id))}/booths/apply`, body);
    },
  },
  {
    name: 'pay_world_convention_booth_fee',
    operation: 'createWorldConventionBoothFee',
    description: 'Pay your booth fee to the organiser on a Worlds rail (cash or cbx). Once per booth. Needs an idempotencyKey.',
    inputSchema: one({ id: CONV, rail: { ...RAIL, description: `${RAIL.description} Pays your booth fee to the organiser.` }, idempotencyKey: KEY }, ['id', 'rail', 'idempotencyKey']),
    handler: (args) => {
      const a = args as A;
      return apiPost(`/v1/world/conventions/${enc(s(a, 'id'))}/booth-fee`, { rail: a.rail }, s(a, 'idempotencyKey'));
    },
  },
  {
    name: 'set_world_convention_my_booth',
    operation: 'updateWorldConventionMyBooth',
    description: 'Pick what your convention booth shows: any of your live listings, up to the tier’s capacity.',
    inputSchema: one({ id: CONV, listingIds: { type: 'array', items: ID, maxItems: 24, description: 'Ids of your live Crossly listings to show, in order, up to the tier’s capacity (search_counter_listings finds them).' } }, ['id', 'listingIds']),
    handler: (args) => {
      const { id, ...body } = args as A;
      return apiPut(`/v1/world/conventions/${enc(String(id))}/my-booth`, body);
    },
  },
  {
    name: 'get_world_convention_exhibit',
    operation: 'getWorldConventionExhibit',
    description: 'A convention from the exhibitor side: booth tiers with price, size, listing capacity and booths left, the payment rails on now, and your own booth (status, fee, paid, checked in, listings).',
    inputSchema: one({ id: CONV }, ['id']),
    handler: (args) => apiGet(`/v1/world/conventions/${enc(s(args as A, 'id'))}/exhibit`),
  },
  {
    name: 'list_world_convention_messages',
    operation: 'listWorldConventionMessages',
    description: 'Convention messages you may read. The organiser sees every line (withUserId narrows to one seller); an exhibitor sees theirs and the broadcasts.',
    inputSchema: one({ id: CONV, withUserId: { ...ID, description: 'Organiser only: a seller’s user id, to read only your thread with them.' } }, ['id']),
    handler: (args) => {
      const a = args as A;
      const w = typeof a.withUserId === 'string' && a.withUserId ? `?with=${enc(a.withUserId)}` : '';
      return apiGet(`/v1/world/conventions/${enc(s(a, 'id'))}/messages${w}`);
    },
  },
  {
    name: 'send_world_convention_message',
    operation: 'createWorldConventionMessage',
    description: 'Send a convention message: the organiser to one seller (toUserId) or every seller (no toUserId); an exhibitor always writes to the organiser.',
    inputSchema: one({ id: CONV, body: { type: 'string', minLength: 1, maxLength: 2000, description: 'The message text.' }, toUserId: { ...ID, description: 'Organiser only: the seller’s user id to write to; omit to message every seller.' } }, ['id', 'body']),
    handler: (args) => {
      const { id, ...body } = args as A;
      return apiPost(`/v1/world/conventions/${enc(String(id))}/messages`, body);
    },
  },
];
