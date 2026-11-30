import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Seller profile sharing (spec PF3): what a public profile can be shared as (its shown stats and earned
 * milestones, each with a share page and a 1200x630 card that unfurls on Discord, X and iMessage), and how your
 * own profile travels (views, shares, link previews by app). Read-only: making a card with other settings is
 * the profile tools' create_profile_share_card.
 */
export const sellerProfileShareTools: ToolDef[] = [
  {
    name: 'list_profile_share_targets',
    operation: 'getSellerShareTarget',
    description:
      "What a public seller profile can be shared as: the stats it shows (public display text such as \"$100k+\"; a rounded or " +
      'tier stat never reveals its real number; verified only when computed from sales Crossly recorded through connected ' +
      'marketplaces) and its earned milestones, each with its share page URL and card image URL. Errors with 404 when the ' +
      'profile is private or unknown.',
    inputSchema: {
      type: 'object',
      properties: { handle: { type: 'string', description: "The seller's @handle, without the @." } },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/sellers/${encodeURIComponent(String(args.handle))}/share-targets`, {}),
  },
  {
    name: 'get_profile_share_insights',
    operation: 'getProfileInsight',
    description:
      'How your seller profile travels: views of the profile and its stat / milestone pages, share actions (copy link, copy ' +
      'for Discord, card downloads, the share menu) and link previews by app (Discord, X, iMessage, Slack...), per UTC day, ' +
      'plus the most opened and shared pages. Counts only; bots and your own visits are not views.',
    inputSchema: {
      type: 'object',
      properties: { timeframe: { type: 'string', enum: ['7d', '30d', '90d', '12mo'], description: 'The period. Default 30d.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/profile/insights/${encodeURIComponent(String(args.timeframe ?? '30d'))}`, {}),
  },
];
