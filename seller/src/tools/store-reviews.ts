import { storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Store reviews (api routes/v1/write/storefront-reviews.ts; Hub → Storefront → Reviews): the store's Crossly reviews
 * and the feedback it earned on eBay and Etsy, in one list. Reply in public, take a review off the showcase or pin it
 * there, import new marketplace feedback, and draft replies with AI. Hiding a review never removes it from the
 * store's public list or its rating.
 */
const id = { type: 'string', description: 'Review id (uuid), from reviews_list.' };
const storefrontId = { type: 'string', description: 'Store id; omitted = your default store.' };

const withId = (method: 'POST' | 'PATCH', suffix: string) => (args: Record<string, unknown>) => {
  const { id: reviewId, ...rest } = args as { id: string } & Record<string, unknown>;
  return storeSend(method, `/v1/storefront/reviews/${encodeURIComponent(reviewId)}${suffix}`, rest);
};

export const storeReviewTools: ToolDef[] = [
  {
    name: 'reviews_list',
    description:
      "The store's reviews, Crossly and imported (eBay, Etsy): rating 1-5, text, masked reviewer, item, your reply, and whether it is hidden from or featured on the showcase. meta.total is the full count.",
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Review text or item title contains.' },
        source: { type: 'string', enum: ['crossly', 'ebay', 'etsy', 'all'], description: 'Where the review was left: crossly, ebay, etsy, or all (default).' },
        rating: { type: 'string', enum: ['1', '2', '3', '4', '5', 'all'], description: 'Exactly this many stars, or all (default). eBay feedback: positive 5, neutral 3, negative 1.' },
        reply: { type: 'string', enum: ['needs', 'replied', 'all'], description: 'needs = no reply yet, replied = has one, all (default).' },
        visibility: { type: 'string', enum: ['shown', 'hidden', 'featured', 'all'], description: 'shown = on the showcase, hidden = taken off it, featured = pinned to its front, all (default).' },
        sort: { type: 'string', enum: ['newest', 'oldest', 'lowest', 'highest'], description: 'Order: newest (default), oldest, lowest or highest rating first.' },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Reviews per page (default 25, at most 100).' },
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/storefront/reviews', args as Record<string, unknown>),
  },
  {
    name: 'reviews_summary',
    description:
      "The store's rating across every source (average, count, count per source) and, for eBay and Etsy, whether the store can import their feedback, how many reviews were copied and when.",
    inputSchema: { type: 'object', properties: { storefrontId }, additionalProperties: false },
    handler: (args) => storeGet('/v1/storefront/reviews/summary', args as Record<string, unknown>),
  },
  {
    name: 'reviews_reply',
    description:
      'Reply to a review in public. A Crossly buyer is told about your first reply; replying again edits it. A reply to imported eBay / Etsy feedback shows on Crossly only.',
    inputSchema: {
      type: 'object',
      properties: {
        id,
        body: { type: 'string', minLength: 2, maxLength: 1000, description: 'The reply text, 2-1000 characters. It is public.' },
        storefrontId,
      },
      required: ['id', 'body'],
      additionalProperties: false,
    },
    handler: withId('POST', '/reply'),
  },
  {
    name: 'reviews_set_flags',
    description:
      'Take a review off the showcase (hidden: true) or pin it to its front (featured: true). The showcase is the website’s Reviews / Testimonials sections and the profile quotes; hiding never changes the public list or the rating.',
    inputSchema: {
      type: 'object',
      properties: {
        id,
        hidden: { type: 'boolean', description: 'true = off the showcase; false = back on it. Hiding also unpins it.' },
        featured: { type: 'boolean', description: 'true = pinned to the front of the showcase; false = not pinned.' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: withId('PATCH', ''),
  },
  {
    name: 'reviews_import',
    description:
      'Copy new feedback from eBay and Etsy into the store now (the daily import does the same). Each result says how many were added and updated, or why it did not run (not connected, already running).',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['ebay', 'etsy'], description: 'Only this marketplace; omitted = both.' },
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/storefront/reviews/import', args as Record<string, unknown>),
  },
  {
    name: 'reviews_suggest_reply',
    description:
      "Up to three AI drafts of a reply to a review, on the store's AI routing (scope review-reply). Nothing is posted: pick one and send it with reviews_reply.",
    inputSchema: {
      type: 'object',
      properties: {
        id,
        tone: { type: 'string', enum: ['friendly', 'professional', 'playful', 'minimal'], description: 'Tone of the drafts; omitted = the store’s brand-kit voice.' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: withId('POST', '/suggest-reply'),
  },
];
