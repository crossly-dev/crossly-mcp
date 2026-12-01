import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

export const emailEventsTools: ToolDef[] = [
  {
    name: 'list_email_events',
    operation: 'listEmailEvents',
    description:
      "List the events the seller's email monitor detected but was not certain enough to act on: a possible sale " +
      '("Possible sale on Grailed: <title>, $15"), an ended listing, a cancelled order, an unverified offer. Each ' +
      "card lists the seller's listings it could be about. Confirm with confirm_email_event, or close with " +
      'dismiss_email_event. Sellers never submit emails; these are only events awaiting an answer.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/email-events', { status: 'needs_review' }),
  },
  {
    name: 'lookup_email_event',
    operation: 'getEmailEventLookup',
    description:
      'Find which Crossly order, listing and offer thread one marketplace email is about, by its Message-ID header ' +
      '(identifier-first: never a title match). Pass from (the From header) so the marketplace is named even when ' +
      "Crossly's email monitor has not read that email (email is then null).",
    inputSchema: {
      type: 'object',
      properties: {
        messageId: { type: 'string', description: 'The Message-ID header, with or without <>.' },
        from: { type: 'string', description: 'The From header of the email.' },
      },
      required: ['messageId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/email-events/lookup', {
        messageId: args.messageId as string,
        ...(args.from ? { from: args.from as string } : {}),
      }),
  },
  {
    name: 'confirm_email_event',
    operation: 'createEmailEventConfirm',
    description:
      'Confirm an email-detected event so it acts: a possible sale records the sale and delists the item on the ' +
      'other marketplaces; a cancellation marks the order cancelled (stock is NOT restored). If the card could be ' +
      'about several listings, pass platformListingDbId (from list_email_events candidates) to choose one.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Event UUID from list_email_events.' },
        platformListingDbId: { type: 'string', description: 'The candidate listing the seller picked, when several.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/email-events/${encodeURIComponent(args.id as string)}/confirm`, {
        ...(args.platformListingDbId ? { platformListingDbId: args.platformListingDbId } : {}),
      }),
  },
  {
    name: 'dismiss_email_event',
    operation: 'createEmailEventDismiss',
    description: 'Dismiss an email-detected event ("not a sale"): closes the card and changes nothing.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Event UUID from list_email_events.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/email-events/${encodeURIComponent(args.id as string)}/dismiss`, {}),
  },
];
