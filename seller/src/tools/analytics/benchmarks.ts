/**
 * Seller benchmarks (api routes/v1/read/analytics-depth/benchmarks.ts, write/analytics-benchmarks.ts): how the
 * seller's sell-through, days to sell, take rate and offer discount compare with similar sellers, and the
 * anonymous-sharing opt-out. Spread into `analyticsTools` (../analytics.ts).
 */
import { apiGet, apiPut } from '../../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from '../types.js';

export const ANALYTICS_BENCHMARK_TOOL_DEFS: ToolDef[] = [
  {
    name: 'get_seller_benchmarks',
    description:
      'How the seller compares with similar sellers (same marketplace, top-level category and size band by completed ' +
      'sales in 90 days: starter <10, growing 10-49, established 50-199, power 200+), refreshed nightly. Four measures ' +
      'over the last 90 days: sellThrough90d (share of listings first listed 90-180 days ago that sold within 90 days), ' +
      'medianDaysToSell, takeRate (fees / net sales) and offerDiscount (mean 1 - accepted offer / ask). Rates are ' +
      'fractions 0-1. Each measure has the seller value, n, peers { p25, p50, p75, sellers } and betterThanPct (0-100, ' +
      'the share of the cohort the seller beats, already oriented so higher is better for days and fees) with a ' +
      'standing (top / above / below / bottom quartile). Groups: overall, byPlatform (category "*"), byCategory ' +
      '(platform "*"). A cohort under 20 sellers is hidden: peers null and no percentile. sharing false = the seller ' +
      'opted out and gets no benchmarks. analytics:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/analytics/benchmarks'),
  },
  {
    name: 'get_benchmark_sharing',
    description:
      "Whether the seller's numbers are shared, anonymously, in the seller benchmarks ({ sharing }, default true). " +
      'analytics:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/analytics/benchmarks/sharing'),
  },
  {
    name: 'set_benchmark_sharing',
    description:
      "Turn sharing the seller's numbers in the anonymous seller benchmarks on (the default) or off. Off removes the " +
      'seller from every cohort and they see no benchmarks. Only change it when the seller asks. analytics:write.',
    inputSchema: {
      type: 'object',
      properties: {
        sharing: { type: 'boolean', description: 'true = share (default), false = opt out.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['sharing'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut('/v1/analytics/benchmarks/sharing', { sharing: args.sharing === true }, args.idempotencyKey as string | undefined),
  },
];
