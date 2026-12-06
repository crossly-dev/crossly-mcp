import { apiDelete, apiGet, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Reviews of CREATIONS (decor, wearables, interactive objects and cards a creator made), the buyer's side.
 * Needs a BUYER token. Only a buyer of the creation can review it: a bought copy, or a pack that held the card.
 * The creator replies, hides or reports from Creator Studio (creator_creations_review_* tools).
 */

const FORMAT = {
  type: 'string',
  enum: ['wearable', 'decor', 'interactive', 'card'],
  description: 'The creation format, from get_creations_to_review.',
} as const;
const ID = { type: 'string', description: 'The creation id, from get_creations_to_review (a card is <setId>.<slug>).' } as const;
const seg = (s: string) => encodeURIComponent(s);

export const buyerCreationReviewTools: ToolDef[] = [
  {
    name: 'get_creations_to_review',
    description:
      'Creations the buyer bought (decor, wearables, interactive objects, cards from opened packs), newest first, '
      + 'each with the buyer\'s review of it or null. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: { purchaseRef: { type: 'string', description: 'Only the creation this purchase bought.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/buyer/creations/reviewable', args as Record<string, unknown>),
  },
  {
    name: 'get_creation_page',
    description:
      "A live creation's public page: its rating breakdown, recent reviews and whether the buyer can review it "
      + '(they bought it and have not yet, or want to change theirs). Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: { format: FORMAT, id: ID },
      required: ['format', 'id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { format, id } = args as { format: string; id: string };
      return apiGet(`/v1/buyer/creations/${seg(format)}/${seg(id)}`);
    },
  },
  {
    name: 'review_creation',
    description:
      'Review a creation the buyer bought, or change their review: 1-5 stars and an optional public comment (moderated). '
      + 'One review per creation; calling again replaces it. Write it in the buyer\'s words. Requires buyer:feedback:write.',
    inputSchema: {
      type: 'object',
      properties: {
        format: FORMAT,
        id: ID,
        rating: { type: 'integer', minimum: 1, maximum: 5, description: 'Stars, 1-5.' },
        body: { type: 'string', description: 'Optional public comment, up to 2000 characters.' },
      },
      required: ['format', 'id', 'rating'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { format, id, ...body } = args as { format: string; id: string; rating: number; body?: string };
      return apiPut(`/v1/buyer/creations/${seg(format)}/${seg(id)}/review`, body);
    },
  },
  {
    name: 'remove_creation_review',
    description: 'Remove the buyer\'s review of a creation (its vote leaves the rating). Requires buyer:feedback:write.',
    inputSchema: {
      type: 'object',
      properties: { format: FORMAT, id: ID },
      required: ['format', 'id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { format, id } = args as { format: string; id: string };
      return apiDelete(`/v1/buyer/creations/${seg(format)}/${seg(id)}/review`);
    },
  },
];
