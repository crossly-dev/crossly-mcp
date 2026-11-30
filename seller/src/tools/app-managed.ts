import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * App-managed listings: an OAuth app links listings it already runs on a
 * marketplace into Crossly, reports marketplace events and carries out the
 * commands Crossly sends back. Contract: @crosslister/shared/app-managed-listings.
 */
const FEE =
  "The app's revenue share applies ONLY to sales made on Crossly Shop; sales on eBay or any other marketplace never carry an app fee. ";
const AUTH = 'Needs an app (OAuth) token with scope listings:manage; a seller PAT cannot do this. ';

const SNAPSHOT_DESC =
  'The item as the app sees it on the marketplace: {title, price (dollars), quantity, status:"active"|"ended"|"sold", currency?, url?, images?, description?, sku?, identifiers?, condition?, brand?, categoryId?}. Required when Crossly has no connection for the platform (relayed channel); ignored when it does (direct).';

const LINK_ITEM_PROPS = {
  platform: { type: 'string', description: 'Platform id the listing lives on (e.g. "ebay").' },
  externalId: { type: 'string', description: "The marketplace's own id for the listing (an eBay itemId)." },
  crosslyListingId: { type: 'string', description: 'Attach to this existing Crossly listing instead of creating a new one.' },
  snapshot: { type: 'object', description: SNAPSHOT_DESC },
  sequence: { type: 'integer', minimum: 0, description: "The app's initial sequence for this listing (see send_listing_event)." },
} as const;

const EVENT_PROPS = {
  type: { type: 'string', enum: ['item.updated', 'item.ended', 'item.sold', 'item.relisted'], description: 'What happened on the marketplace.' },
  eventId: {
    type: 'string',
    description: 'Idempotency key, unique per app. Replaying the same eventId returns the first result with status "duplicate". Resend the SAME event after a network error.',
  },
  sequence: {
    type: 'integer',
    minimum: 0,
    description:
      'Non-negative integer the app increases per listing (marketplace revision or epoch ms). State events (updated/ended/relisted) apply only when sequence is higher than the last applied; otherwise status is "stale" (200, ignored, never retry). item.sold is never dropped as stale.',
  },
  occurredAt: { type: 'string', description: 'When it happened on the marketplace (ISO 8601).' },
  changes: { type: 'object', description: 'item.updated: any of {title, price, quantity, url, images} (price in dollars).' },
  reason: { type: 'string', description: 'item.ended: why it ended.' },
  newExternalId: { type: 'string', description: 'item.relisted: the new marketplace id when the relist issued one (eBay).' },
  price: { type: 'number', description: 'item.relisted: new price in dollars.' },
  quantity: { type: 'integer', description: 'item.relisted: new quantity.' },
  order: {
    type: 'object',
    description:
      "item.sold: {orderId, salePrice (dollars), lineId? (multi-item orders: one event per line), quantity?, shippingCharged?, platformFee?, currency?, soldAt?, buyer?:{username?,name?,email?,address?}}. Runs Crossly's normal sale handling (dedup on platform + orderId + line), so every OTHER channel delists. No app fee on the sale unless it was made on Crossly Shop.",
  },
} as const;

const COMMAND_ID = { commandId: { type: 'string', description: 'The listing command id.' } } as const;

export const appManagedTools: ToolDef[] = [
  {
    name: 'link_listing',
    operation: 'createListingLink',
    description:
      'Link ONE live marketplace listing the app already manages into Crossly (idempotent: relinking returns outcome "already_linked"). ' +
      "Direct channel: Crossly holds the seller's own connection and verifies the item by id. Relayed channel: only the app can reach the marketplace, so send a snapshot; Crossly then sends commands (delist/update/relist) to the app. " +
      FEE + AUTH + 'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { ...LINK_ITEM_PROPS, ...IDEMPOTENCY_PROP },
      required: ['platform', 'externalId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/link', body, idempotencyKey);
    },
  },
  {
    name: 'link_listings_bulk',
    operation: 'createListingLinkBulk',
    description:
      'Link up to 100 live marketplace listings in one call. Failures are per item in data[] (ok:false with error.code), not an HTTP error; meta counts linked / alreadyLinked / failed. ' +
      FEE + AUTH + 'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description: 'Up to 100 link requests, each {platform, externalId, crosslyListingId?, snapshot?, sequence?}.',
          items: { type: 'object', properties: LINK_ITEM_PROPS, required: ['platform', 'externalId'] },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['items'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/link/bulk', body, idempotencyKey);
    },
  },
  {
    name: 'get_listing_management',
    operation: 'getListingManagement',
    description:
      'Read the managed-listing record for a Crossly listing: managing app, platform + externalId, channel (direct|relayed), verification (verified|attested|mismatch), open commands, any command needing attention, and crosslyShopFeeBps. Returns { data: null } when the listing is not managed. ' +
      FEE + 'Scope listings:read (app or seller token).',
    inputSchema: {
      type: 'object',
      properties: { listingId: { type: 'string', description: 'The Crossly listing id.' } },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/listings/${encodeURIComponent(String(args.listingId))}/management`),
  },
  {
    name: 'unlink_listing',
    operation: 'createListingUnlink',
    description:
      'Stop the app managing a listing. The listing stays live everywhere; pending commands are cancelled; the Crossly Shop fee ends for future sales. On a relayed link the platform row is kept but Crossly cannot act on it until the seller connects that platform (platformConnection: "not_connected"). ' +
      FEE + 'App token needs listings:manage; a seller token needs listings:write. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { listingId: { type: 'string', description: 'The Crossly listing id.' }, ...IDEMPOTENCY_PROP },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/listings/${encodeURIComponent(String(args.listingId))}/unlink`, {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'send_listing_event',
    operation: 'createListingEvent',
    description:
      'Report ONE marketplace event (item.updated / item.ended / item.sold / item.relisted) for a managed listing. ' +
      'Result status: "applied", "duplicate" (eventId already seen), "stale" (a newer sequence was already applied; ignored, do not retry) or "rejected" (error.code event_invalid). ' +
      'The event writes the app-owned marketplace row, never the master listing. ' + FEE + AUTH,
    inputSchema: {
      type: 'object',
      properties: { listingId: { type: 'string', description: 'The Crossly listing id.' }, ...EVENT_PROPS },
      required: ['listingId', 'type', 'eventId', 'sequence'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listingId, ...event } = args as Record<string, unknown>;
      return apiPost(`/v1/listings/${encodeURIComponent(String(listingId))}/events`, event);
    },
  },
  {
    name: 'send_listing_events',
    operation: 'createListingEvent2',
    description:
      'Report up to 100 marketplace events at once, each addressed by platform + externalId. Returns one result per event in order (applied | duplicate | stale | rejected). ' +
      FEE + AUTH,
    inputSchema: {
      type: 'object',
      properties: {
        events: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description: 'Events as in send_listing_event (type, eventId, sequence, ...) each also carrying platform and externalId instead of a listingId.',
          items: {
            type: 'object',
            properties: {
              platform: { type: 'string', description: 'Platform id (e.g. "ebay").' },
              externalId: { type: 'string', description: "The marketplace's listing id." },
              ...EVENT_PROPS,
            },
            required: ['platform', 'externalId', 'type', 'eventId', 'sequence'],
          },
        },
      },
      required: ['events'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/listings/events', { events: args.events }),
  },
  {
    name: 'list_listing_commands',
    operation: 'listListingCommands',
    description:
      'List the open listing commands Crossly has sent this app (relayed channel): delist, update or relist, with state pending|acked. The poll fallback for the listing.*_requested webhooks. ' +
      'Ack within 15 minutes or the command expires; once acked, complete or fail within 24 hours. ' + FEE + AUTH,
    inputSchema: {
      type: 'object',
      properties: {
        state: { type: 'string', description: 'Filter by state: pending, acked, completed, failed, expired or cancelled; comma-separate several (e.g. "pending,acked"). Omit for open commands.' },
        type: { type: 'string', description: 'Filter by command type: delist, update or relist; comma-separate several.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size.' },
        page: { type: 'integer', minimum: 1, description: '1-indexed page.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/listing-commands', args),
  },
  {
    name: 'ack_listing_command',
    operation: 'createListingCommandAck',
    description: 'Acknowledge a listing command (pending -> acked) to say the app is working on it. Do this within 15 minutes of creation or it expires and the seller is told. ' + AUTH,
    inputSchema: { type: 'object', properties: { ...COMMAND_ID, ...IDEMPOTENCY_PROP }, required: ['commandId'], additionalProperties: false },
    handler: (args) =>
      apiPost(`/v1/listing-commands/${encodeURIComponent(String(args.commandId))}/ack`, {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'complete_listing_command',
    operation: 'createListingCommandComplete',
    description:
      'Report a listing command done on the marketplace (acked -> completed). Pass newExternalId when a relist issued a new marketplace id (eBay). Completing an expired or cancelled command is command_state_conflict. ' + AUTH,
    inputSchema: {
      type: 'object',
      properties: {
        ...COMMAND_ID,
        newExternalId: { type: 'string', description: 'The new marketplace id when a relist issued one.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['commandId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { commandId, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`/v1/listing-commands/${encodeURIComponent(String(commandId))}/complete`, body, idempotencyKey);
    },
  },
  {
    name: 'fail_listing_command',
    operation: 'createListingCommandFail',
    description:
      'Report a listing command failed (state failed) with a reason the seller will see. Set permanent:true when the app will not retry (e.g. the item no longer exists). ' + AUTH,
    inputSchema: {
      type: 'object',
      properties: {
        ...COMMAND_ID,
        reason: { type: 'string', description: 'Why it failed; shown to the seller.' },
        permanent: { type: 'boolean', description: 'True = the app will not retry.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['commandId', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { commandId, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`/v1/listing-commands/${encodeURIComponent(String(commandId))}/fail`, body, idempotencyKey);
    },
  },
];
