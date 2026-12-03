import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Email connections (spec CN6): the mailboxes Crossly reads marketplace email from, each one's inbox of picked-up
 * emails and what Crossly did with each, and re-processing one. Per store (`storefrontId`). Gmail / Outlook connect
 * in the seller's browser (OAuth) from Settings › Platforms › Email, so there is no tool to add one.
 */
const WATCH = {
  type: ['array', 'null'],
  items: { type: 'string' },
  description:
    'The marketplaces this mailbox is read for (ebay, poshmark, mercari, depop, grailed, vinted, etsy, facebook, ' +
    'whatnot, offerup, vestiaire, stockx, reverb, tcgplayer, bonanza, shopify). null = every marketplace.',
} as const;

const enc = (v: unknown) => encodeURIComponent(String(v));

export const emailConnectionsTools: ToolDef[] = [
  {
    name: 'list_email_connections',
    operation: 'listConnectionEmail',
    description:
      "List the seller's email connections (Gmail, Outlook, IMAP): health (ok / trouble / needs_reconnect / paused), " +
      'when each was last scanned, and which marketplaces it watches.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/connections/email', args),
  },
  {
    name: 'get_email_connection',
    operation: 'getConnectionEmail',
    description:
      'One email connection: health and its sentence, last scan, watched marketplaces, and its 7-day counts.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Email connection UUID.' }, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...args }) => storeGet(`/v1/connections/email/${enc(id)}`, args),
  },
  {
    name: 'list_email_connection_emails',
    operation: 'listConnectionEmailEmails',
    description:
      "An email connection's inbox: the marketplace emails Crossly picked up and the outcome of each (recorded the " +
      'sale, matched one already recorded, waiting on the seller, ignored and why, not recognised). Filters: q ' +
      '(subject / item / order number), platform, type (sale, offer, shipped, delist, label, message, cancel, payout, ' +
      'notice), match (matched / unmatched), from / to (YYYY-MM-DD). Page with meta.next_cursor as cursor.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Email connection UUID.' },
        q: { type: 'string', description: 'Search the subject, the item title and the order number.' },
        platform: { type: 'string', description: 'Only emails from this marketplace (a platform id such as ebay).' },
        type: {
          type: 'string',
          enum: ['sale', 'offer', 'shipped', 'delist', 'label', 'message', 'cancel', 'payout', 'notice'],
          description:
            'Kind of email: sale (sold), offer (offers and updates), shipped (shipped or delivered), delist (a ' +
            'listing ended), label (a shipping label is ready), message (a buyer message), cancel (cancels, ' +
            'returns, refunds), payout (a payout was sent), notice (account notices).',
        },
        match: {
          type: 'string',
          enum: ['matched', 'unmatched'],
          description: 'matched = Crossly recognised the email; unmatched = it did not (yet) know its layout.',
        },
        from: { type: 'string', description: 'Picked up on or after this day, YYYY-MM-DD.' },
        to: { type: 'string', description: 'Picked up on or before this day, YYYY-MM-DD.' },
        cursor: { type: 'string', description: 'meta.next_cursor from the previous page.' },
        limit: { type: 'number', minimum: 1, maximum: 100, description: 'Emails per page, 1-100 (default 25).' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...args }) => storeGet(`/v1/connections/email/${enc(id)}/emails`, args),
  },
  {
    name: 'update_email_connection',
    operation: 'updateConnectionEmail',
    description:
      'Change an email connection: label, watchedPlatforms, or isActive (false pauses scanning, true resumes it). ' +
      'Changing an IMAP server or username needs the password too; the sign-in is verified before it is saved.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Email connection UUID.' },
        label: { type: ['string', 'null'], description: "The seller's own name for the mailbox; null clears it." },
        watchedPlatforms: WATCH,
        isActive: { type: 'boolean', description: 'false pauses scanning, true resumes it.' },
        host: { type: 'string', description: 'IMAP only: a new server name (needs password too).' },
        port: { type: 'number', description: 'IMAP only: a new port (IMAP over SSL, usually 993).' },
        username: { type: 'string', description: 'IMAP only: a new username, usually the full email address.' },
        password: { type: 'string', description: 'IMAP only: the app password; verified before it is saved.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...args }) => storeSend('PATCH', `/v1/connections/email/${enc(id)}`, args),
  },
  {
    name: 'check_email_connection',
    operation: 'createConnectionEmailCheck',
    description:
      'Check an email connection now: sign in to it live (IMAP login, or a working Gmail / Outlook token) and, when ' +
      'that works and it is not paused, scan it straight away. data.ok false comes with a plain reason (e.g. reconnect it).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Email connection UUID.' }, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...args }) => storeSend('POST', `/v1/connections/email/${enc(id)}/check`, args),
  },
  {
    name: 'add_imap_email_connection',
    operation: 'createConnectionEmailImap',
    description:
      'Add an IMAP mailbox (iCloud, Yahoo, AOL, Fastmail, Zoho, GMX, a custom server). Most providers need an app ' +
      'password, not the normal one. The sign-in is verified before it is saved; a refusal is a 400 with a plain ' +
      'reason. Gmail and Outlook are better connected with Google / Microsoft sign-in from Settings › Platforms › Email.',
    inputSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: 'IMAP server, e.g. imap.mail.me.com' },
        port: { type: 'number', description: 'Default 993 (IMAP over SSL).' },
        username: { type: 'string', description: 'Usually the full email address.' },
        password: { type: 'string', description: 'The app password.' },
        preset: {
          type: ['string', 'null'],
          description: 'gmail, outlook, icloud, yahoo, aol, fastmail, zoho, gmx, other',
        },
        label: { type: ['string', 'null'], description: "The seller's own name for the mailbox." },
        watchedPlatforms: WATCH,
        ...STOREFRONT_ID_PROP,
      },
      required: ['host', 'username', 'password'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/connections/email/imap', args),
  },
  {
    name: 'disconnect_email_connection',
    operation: 'deleteConnectionEmail',
    description:
      'Disconnect an email connection: Crossly stops reading it. Emails already processed stay in Activity. ' +
      'Ask the seller first.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Email connection UUID.' }, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...args }) => storeSend('DELETE', `/v1/connections/email/${enc(id)}`, args),
  },
  {
    name: 'get_email_event',
    description:
      'One marketplace email from an inbox: its outcome, the fields Crossly read (item, price, order number), and ' +
      'whether it can be re-processed. Add preview: true for its sanitized text (addresses hidden).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Email UUID from list_email_connection_emails.' },
        preview: { type: 'boolean', description: 'true returns the sanitized preview text instead of the detail.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    // Two literal paths, not a conditional suffix: the v1 parity check reads each route from the tool's text.
    handler: ({ id, preview, ...args }) =>
      preview ? storeGet(`/v1/email-events/${enc(id)}/preview`, args) : storeGet(`/v1/email-events/${enc(id)}`, args),
  },
  {
    name: 'reprocess_email_event',
    operation: 'createEmailEventReprocess',
    description:
      'Run one marketplace email again with the current templates: for one Crossly did not recognise, could not ' +
      'finish, or ignored. Refused for an email that already changed something (it could act twice).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Email UUID.' }, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...args }) => storeSend('POST', `/v1/email-events/${enc(id)}/reprocess`, args),
  },
  {
    name: 'push_email_event',
    description:
      'Send one marketplace email to Crossly by its raw RFC822 source (base64 or base64url, up to 12 MB): it runs ' +
      'through the same pipeline as a forwarded email and answers what Crossly did and the order, listing or offer ' +
      'it matched. Sending the same email twice is a duplicate, never counted twice.',
    inputSchema: {
      type: 'object',
      properties: {
        raw: { type: 'string', description: 'The raw RFC822 message, base64 or base64url encoded.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['raw'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/email-events/push', args),
  },
];
