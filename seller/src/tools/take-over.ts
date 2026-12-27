import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Take over / relist under Crossly — for a listing (or order) another app
 * manages. Seller token only (listings:write / orders:write). Contract:
 * @crosslister/shared/take-over.
 */
const ROW = {
  listingId: { type: 'string', description: 'The Crossly listing id.' },
  platform: { type: 'string', description: 'The marketplace the managed item lives on (e.g. "ebay").' },
} as const;
const TAKE_OVER_PROPS = {
  mode: {
    type: 'string',
    enum: ['direct', 'full'],
    description:
      '"direct" (default): the app stays the manager (badge, Crossly Shop fee) but Crossly makes marketplace changes itself. "full": also unlink the app; its Crossly Shop fee stops for future sales.',
  },
  confirm: {
    type: 'boolean',
    description:
      'Required when the app already acknowledged a command for this item (otherwise 409 app_command_in_flight). Crossly then tells the app to stop.',
  },
} as const;
const enc = (v: unknown) => encodeURIComponent(String(v));

export const takeOverTools: ToolDef[] = [
  {
    name: 'take_over_listing',
    operation: 'createListingPlatformTakeOver',
    description:
      "Have Crossly act on an app-managed marketplace item ITSELF. Needs the seller's own connection for that platform (else 409 connection_required with a connect URL); the item is verified by id as belonging to that account first. Open app commands are withdrawn (command.cancelled) and re-issued directly. Seller token, scope listings:write. Pass an idempotencyKey on retries.",
    inputSchema: {
      type: 'object',
      properties: { ...ROW, ...TAKE_OVER_PROPS, ...IDEMPOTENCY_PROP },
      required: ['listingId', 'platform'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        `/v1/listings/${enc(args.listingId)}/platforms/${enc(args.platform)}/take-over`,
        { mode: args.mode, confirm: args.confirm },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'take_over_order',
    operation: 'createOrderTakeOver',
    description:
      "Take over the app-managed item behind an order so its actions (tracking, cancel, refund, buyer messages) go through the seller's own connection; a missing buyer address is fetched. Seller token, scope orders:write.",
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'The Crossly order id.' },
        ...TAKE_OVER_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['orderId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        `/v1/orders/${enc(args.orderId)}/take-over`,
        { mode: args.mode, confirm: args.confirm },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'reclone_listing',
    operation: 'createListingPlatformReclone',
    description:
      "End ONE marketplace item and relist it under Crossly (for items Crossly cannot manage where they are, e.g. another tool's eBay Inventory listing). DESTRUCTIVE: the item loses its watchers, sold count and sales history, Promoted Listings campaign and open offers, and its item number changes. Ask the seller first and pass consent: true only after they agree. Refused while an order awaits fulfilment or an auction has bids. The new listing is published only after the old one is confirmed ended. Seller token, scope listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        ...ROW,
        consent: { type: 'boolean', description: 'Must be true: the seller agreed to the consequences above.' },
        acceptPendingOffers: {
          type: 'boolean',
          description: 'Required when the item has open Best Offers (they will be cancelled).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingId', 'platform', 'consent'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        `/v1/listings/${enc(args.listingId)}/platforms/${enc(args.platform)}/reclone`,
        { consent: args.consent, acceptPendingOffers: args.acceptPendingOffers },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'get_listing_reclone_status',
    operation: 'getListingPlatformReclone',
    description:
      'The latest relist-under-Crossly run for a listing on a platform: state (ending, awaiting_seller, confirming_end, publishing, completed, failed, cancelled), the new item id, and any message for the seller. Scope listings:read.',
    inputSchema: {
      type: 'object',
      properties: { ...ROW },
      required: ['listingId', 'platform'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/listings/${enc(args.listingId)}/platforms/${enc(args.platform)}/reclone`),
  },
  {
    name: 'reclone_seller_ended',
    operation: 'createListingPlatformRecloneSellerEnded',
    description:
      'Tell Crossly the seller ended the old item on the marketplace themselves (state awaiting_seller). Crossly checks with the marketplace first; if it is still live the answer is 409 still_live. Seller token, scope listings:write.',
    inputSchema: {
      type: 'object',
      properties: { ...ROW, ...IDEMPOTENCY_PROP },
      required: ['listingId', 'platform'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        `/v1/listings/${enc(args.listingId)}/platforms/${enc(args.platform)}/reclone/seller-ended`,
        {},
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'cancel_reclone',
    operation: 'createListingPlatformRecloneCancel',
    description:
      'Cancel a relist-under-Crossly that is still waiting for the seller to end the old item. Seller token, scope listings:write.',
    inputSchema: {
      type: 'object',
      properties: { ...ROW, ...IDEMPOTENCY_PROP },
      required: ['listingId', 'platform'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        `/v1/listings/${enc(args.listingId)}/platforms/${enc(args.platform)}/reclone/cancel`,
        {},
        args.idempotencyKey as string | undefined,
      ),
  },
];
