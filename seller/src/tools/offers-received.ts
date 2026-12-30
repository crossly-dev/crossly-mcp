import { apiGet } from '../api.js';
import { PAGINATION_PROPS, ToolDef } from './types.js';

/**
 * The log of offers buyers made, on every marketplace (GET /v1/offers/received). Its own file and its own array:
 * the hosted default toolset is built from named arrays (directory.ts), so this tool is served by `orders`, `core`
 * and `all`, never by the default.
 */
export const offersReceivedTools: ToolDef[] = [
  {
    name: 'list_received_offers',
    description:
      "List the offers buyers made on the seller's listings, on every marketplace, newest recorded first. Each row: " +
      'id, platform (the marketplace id), listingId and title (the listing, when known), offerCents (what the buyer ' +
      'offered), counterCents, status (open, accepted, declined, expired, countered), receivedAt, expiresAt, ' +
      'createdAt (when Crossly recorded it) and how it is answered: answerVia "conversation" = respond_to_offer with ' +
      "the row's conversationId; \"crossly_offer\" = respond_to_crossly_offer with the row's crosslyOfferId (not its id); " +
      '"none" = it cannot be answered here, the seller answers it on the marketplace. Never pick a conversation by ' +
      'listing or amount. Pass createdSince to read only what is new since a time. Answer only when the seller ' +
      'asks. inbox:read.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PAGINATION_PROPS,
        platform: { type: 'string', description: 'Only offers of this marketplace id, e.g. ebay, poshmark.' },
        createdSince: {
          type: 'string',
          description: 'ISO 8601 time: only offers Crossly recorded at or after it.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/offers/received', {
        page: args.page,
        limit: args.limit,
        platform: args.platform,
        createdSince: args.createdSince,
      }),
  },
];
