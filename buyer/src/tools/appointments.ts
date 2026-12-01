import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The buyer's appointments with stores (viewings, consignment intake, authentication checks, wholesale calls), booked
 * on each store's Calendoro booking page. Needs a BUYER token (`buyer:orders:*`). Booking itself happens on the
 * store page; these read and cancel what is booked.
 */
export const appointmentTools: ToolDef[] = [
  {
    name: 'list_my_appointments',
    description:
      "The buyer's appointments with stores: `upcoming` (soonest first) and `past` (latest first). Each has `id`, " +
      '`title`, `storeName`, `startsAt` / `endsAt`, `status` (confirmed, pending, cancelled, no_show, completed), ' +
      '`location` and `manageUrl` (the page to reschedule on). Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/appointments'),
  },
  {
    name: 'cancel_my_appointment',
    description:
      'Cancel one of the buyer\'s upcoming appointments by `id` (from list_my_appointments). The store is told, with ' +
      'the `reason` when given. Requires buyer:orders:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The appointment id, from list_my_appointments.' },
        reason: { type: 'string', description: 'Why, for the store (optional).' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, reason } = args as { id: string; reason?: string };
      return apiPost(`/v1/buyer/appointments/${encodeURIComponent(id)}/cancel`, reason ? { reason } : {});
    },
  },
];
