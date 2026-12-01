import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Appointments buyers book with the store (viewings, consignment intake, authentication checks, wholesale calls),
 * booked on the store's Calendoro account. Backed by /v1/appointments/*. Crossly's own tools: Calendoro's /mcp is
 * not proxied.
 */
const enc = encodeURIComponent;

export const appointmentTools: ToolDef[] = [
  {
    name: 'appointments_list_types',
    description:
      "List the store's appointment types (what buyers can book: viewings, consignment intake, authentication checks, " +
      'wholesale calls), disabled ones too. Each has `id`, `title`, `purpose`, `durationMinutes`, `location` ' +
      '({ kind: in_person | phone | video, value }) and `active`. Use an `id` with appointments_book. ' +
      '`meta.enabled` is false when appointments are not switched on.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/appointments/types', args),
  },
  {
    name: 'appointments_list_bookings',
    description:
      "List the store's booked appointments: `when` upcoming (default, soonest first) or past (latest first). Each has " +
      '`id`, `typeTitle`, `startsAt` / `endsAt`, `status` (confirmed, pending, cancelled, no_show, completed), ' +
      '`invitee` { name, email } and `location`. Page with `cursor` from `meta.nextCursor`.',
    inputSchema: {
      type: 'object',
      properties: {
        when: { type: 'string', enum: ['upcoming', 'past'], description: 'upcoming: from now on, soonest first (default). past: before now, latest first.' },
        cursor: { type: 'string', description: 'meta.nextCursor of the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Default 25.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/appointments/bookings', args),
  },
  {
    name: 'appointments_book',
    description:
      'Book an appointment for a buyer: an appointment type (`typeId` from appointments_list_types), an open time ' +
      '(`startAt`, one of the times appointments_open_times returns) in `timeZone`, and who it is for ' +
      '(`name`, `email`; Calendoro emails them the confirmation). Fails with 409 when the time was just taken: read ' +
      'the open times again and pick another.',
    inputSchema: {
      type: 'object',
      properties: {
        typeId: { type: 'string', description: 'The appointment type id, from appointments_list_types.' },
        startAt: { type: 'string', description: 'ISO 8601 instant, one of the open times.' },
        timeZone: { type: 'string', description: "IANA zone the buyer sees the time in, e.g. 'America/New_York'." },
        name: { type: 'string', description: 'Who the appointment is for (their name as the store sees it).' },
        email: { type: 'string', description: 'Their email; Calendoro sends the confirmation and reminders there.' },
        note: { type: 'string', description: 'A note for the appointment.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['typeId', 'startAt', 'timeZone', 'name', 'email'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/appointments/bookings', args),
  },
  {
    name: 'appointments_cancel',
    description:
      'Cancel a booked appointment by its booking `id` (from appointments_list_bookings). The buyer is told, with the ' +
      '`reason` when given. Cannot be undone: the buyer has to book again.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The booking id.' },
        reason: { type: 'string', description: 'Why, sent to the buyer (optional).' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args;
      return storeSend('POST', `/v1/appointments/bookings/${enc(String(id))}/cancel`, rest);
    },
  },
];

const TYPE_FIELDS = {
  title: { type: 'string', description: 'What buyers see, e.g. "Private viewing".' },
  description: { type: 'string', description: 'More detail shown on the booking page (optional).' },
  purpose: {
    type: 'string',
    enum: ['viewing', 'consignment_intake', 'authentication', 'wholesale_call', 'other'],
    description:
      'viewing: see items in person; consignment_intake: bring items to consign; authentication: have an item checked; ' +
      'wholesale_call: a trade buyer call; other.',
  },
  durationMinutes: { type: 'integer', minimum: 5, maximum: 720, description: 'How long it lasts, in minutes.' },
  location: {
    type: 'object',
    description: 'Where it happens: { kind, value }; value is the address or the phone number, none for video.',
    properties: {
      kind: { type: 'string', enum: ['in_person', 'phone', 'video'], description: 'in_person at an address, phone (the store calls), video (a meeting link per booking).' },
      value: { type: 'string', description: 'The address (in person) or the number to call (phone).' },
    },
    required: ['kind'],
  },
  bufferBeforeMinutes: { type: 'integer', minimum: 0, maximum: 1440, description: 'Free minutes kept before each appointment.' },
  bufferAfterMinutes: { type: 'integer', minimum: 0, maximum: 1440, description: 'Free minutes kept after each appointment.' },
  minimumNoticeMinutes: { type: 'integer', minimum: 0, description: 'How far ahead a buyer must book (default 240).' },
  maxHorizonDays: { type: 'integer', minimum: 1, maximum: 730, description: 'How many days ahead it can be booked (default 60).' },
  active: { type: 'boolean', description: 'False disables it: hidden from buyers, booked appointments stand.' },
};

const RANGE = { type: 'object', properties: { start: { type: 'string' }, end: { type: 'string' } }, required: ['start', 'end'] };

/** The rest of the /v1/appointments surface: types, open times, hours, moving and no-shows. */
export const appointmentManageTools: ToolDef[] = [
  {
    name: 'appointments_create_type',
    description:
      'Create an appointment type buyers can book on the store page (a viewing, consignment intake, authentication ' +
      'check or wholesale call): title, durationMinutes and location are required; video gets a meeting link per booking.',
    inputSchema: {
      type: 'object',
      properties: { ...TYPE_FIELDS, ...STOREFRONT_ID_PROP },
      required: ['title', 'durationMinutes', 'location'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/appointments/types', args),
  },
  {
    name: 'appointments_update_type',
    description: 'Change an appointment type by `id`; `active: false` disables it (booked appointments stand).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The appointment type id, from appointments_list_types.' }, ...TYPE_FIELDS, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args;
      return storeSend('PATCH', `/v1/appointments/types/${enc(String(id))}`, rest);
    },
  },
  {
    name: 'appointments_open_times',
    description:
      'The open times of an appointment type (`id`) between `start` and `end` (YYYY-MM-DD), as ISO instants, listed ' +
      'for `timeZone`. Pick one for appointments_book or appointments_reschedule.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The appointment type id, from appointments_list_types.' },
        start: { type: 'string', description: 'First day, YYYY-MM-DD.' },
        end: { type: 'string', description: 'Last day, YYYY-MM-DD.' },
        timeZone: { type: 'string', description: "IANA zone the days are read in, e.g. 'America/New_York'." },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id', 'start', 'end', 'timeZone'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args;
      return storeGet(`/v1/appointments/types/${enc(String(id))}/slots`, rest);
    },
  },
  {
    name: 'appointments_get_hours',
    description: "The store's weekly appointment hours: timeZone, ranges per ISO weekday ('1' = Monday) and date overrides.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/appointments/availability', args),
  },
  {
    name: 'appointments_set_hours',
    description:
      "Replace the store's weekly appointment hours. `weekly` maps ISO weekdays ('1' = Monday … '7' = Sunday) to " +
      "ranges of { start, end } in HH:MM; a missing day is closed. `overrides` replace single dates (empty ranges close it).",
    inputSchema: {
      type: 'object',
      properties: {
        timeZone: { type: 'string', description: "IANA zone the hours are local to, e.g. 'America/New_York'." },
        weekly: { type: 'object', additionalProperties: { type: 'array', items: RANGE }, description: "Ranges per ISO weekday: { '1': [{ start: '10:00', end: '17:00' }], … }." },
        overrides: {
          type: 'array',
          description: 'Dates whose hours replace the weekly ones: [{ date: YYYY-MM-DD, ranges }]; empty ranges close the date.',
          items: { type: 'object', properties: { date: { type: 'string' }, ranges: { type: 'array', items: RANGE } }, required: ['date', 'ranges'] },
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['timeZone', 'weekly'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('PUT', '/v1/appointments/availability', args),
  },
  {
    name: 'appointments_reschedule',
    description: 'Move a booked appointment (`id`) to another open time (`startAt`); the buyer is told.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The booking id, from appointments_list_bookings.' },
        startAt: { type: 'string', description: 'The new time: an ISO instant from appointments_open_times.' },
        reason: { type: 'string', description: 'Why, sent to the buyer (optional).' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id', 'startAt'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args;
      return storeSend('POST', `/v1/appointments/bookings/${enc(String(id))}/reschedule`, rest);
    },
  },
  {
    name: 'appointments_mark_no_show',
    description: 'Mark that the buyer did not come to a booked appointment (`id`).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The booking id, from appointments_list_bookings.' }, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args;
      return storeSend('POST', `/v1/appointments/bookings/${enc(String(id))}/no-show`, rest);
    },
  },
];
