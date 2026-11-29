import { apiGet } from '../../api.js';
import { ToolDef } from '../types.js';

/**
 * Publish readiness (`listings.readiness`): the check every publish runs first (api-orders
 * platform-dispatcher/publish-readiness.ts). Ask before crossposting so an agent fixes a gap instead of
 * discovering it in `skipped`.
 */
export const listingsReadiness: ToolDef[] = [
  {
    name: 'check_listing_readiness',
    description:
      'Can this listing publish to each marketplace, and what is missing? The seller\'s store policies and default ' +
      'policies fill in first (Crossly gives every seller a default shipping, return and payment policy); a ' +
      'marketplace still missing a required term (shipping charge, who pays shipping, handling time, ship-from ZIP, ' +
      'returns, payment) comes back with ready=false, `missing` [{ kind, key, label }], a seller-readable `reason` ' +
      'and `fixPath` (the Settings → Policies page). A publish to that marketplace is held with the same reason. ' +
      'Fix it with update_listing (overrides.<platform>.shippingCost / handlingTimeDays / itemLocationZip …) or the ' +
      'policy preset tools.',
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'Listing UUID.' },
        platforms: {
          type: 'array',
          items: { type: 'string' },
          description: 'Marketplaces to check (platform ids). Default: every marketplace the listing has settings for.',
        },
      },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const platforms = Array.isArray(args.platforms) ? (args.platforms as string[]).join(',') : undefined;
      return apiGet(`/v1/listings/${encodeURIComponent(String(args.listingId))}/readiness`, platforms ? { platforms } : {});
    },
  },
];
