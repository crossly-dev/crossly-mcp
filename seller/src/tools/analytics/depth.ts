/**
 * The analytics overhaul's read tools (docs/ANALYTICS-API.md §9): overview, item performance, item deep-dive,
 * compare, marketplaces, niches and inventory. Each calls the /v1 twin of a dashboard page; responses are
 * `{ data: <payload> }`. Spread into `analyticsTools` (../analytics.ts), which registry.ts registers.
 */
import { apiGet } from '../../api.js';
import type { ToolDef } from '../types.js';
import { ANALYTICS_FILTER_PROPS, analyticsQuery, METRIC_DEFINITIONS, READING_NOTES } from './filters.js';

const enc = encodeURIComponent;

const SEGMENT_DIMS = [
  'category', 'subcategory', 'brand', 'condition', 'size', 'source', 'department', 'priceBand', 'ageBand', 'label', 'tag',
  'buyer_region',
];
// The sort keys the /v1 routes accept (the service's own lists); anything else is a 400.
const MARKETPLACE_SORTS = [
  'netSales', 'netProfit', 'unitsSold', 'asp', 'takeRate', 'marginRate', 'shippingSubsidy', 'medianDaysToSell',
  'sellThroughRate', 'cancelRate', 'returnRate', 'offerAcceptRate', 'avgOfferPctOfAsk', 'viewsPerListingDay', 'favoriteRate',
  'platform', 'activeListings', 'staleListings',
];
const SEGMENT_SORTS = [
  'netSales', 'netProfit', 'unitsSold', 'sellThrough', 'medianDaysToSell', 'margin', 'marginRate', 'roi', 'asp',
  'listedCount', 'activeCount', 'share', 'label',
];
const DIM_DESCRIPTION =
  'The dimension: category = main category; subcategory = main > sub; brand; condition; size; source = where the ' +
  'item was acquired (else the vendor of its sourcing-log receipt); department; priceBand = the ask in <$10, $10-25, ' +
  '$25-50, $50-100, $100-250, $250+; ageBand = days live at sale (or now): <7, 7-30, 30-90, 90+; label = inventory ' +
  'label and tag = listing or item tag (a sale counts under EACH one it carries, so shares can add past 100%); ' +
  'buyer_region = where the sale shipped: US-XX for a US state, US when the state is unknown, else the country code. ' +
  'buyer_region rows have sales figures and avgShippingCostCents but no listed counts or sell-through.';

export const ANALYTICS_DEPTH_TOOL_DEFS: ToolDef[] = [
  {
    name: 'get_analytics_overview',
    operation: 'getAnalyticOverview',
    description:
      'The analytics Overview: start here for "how is my business doing". KPIs with deltas vs the comparison window ' +
      '(netSales, netProfit, unitsSold, asp, marginRate, sellThroughRate, medianDaysToSell, activeListings, takeRate), ' +
      'the trend series (zero-filled), the split by marketplace, top 8 categories and brands, top 10 items, per-store ' +
      'split when there are 2+ stores, the sell-through cohort, data health and up to 5 insights (each fires only when ' +
      'its sample-size guard passes). Use list_item_performance for listing-level rows and compare_marketplaces for ' +
      `channel detail. ${METRIC_DEFINITIONS} ${READING_NOTES} analytics:read.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...ANALYTICS_FILTER_PROPS,
        stores: { type: 'array', items: { type: 'string' }, description: 'Only these store ids (multi-store sellers).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/overview', analyticsQuery(args, ['stores'])),
  },
  {
    name: 'list_item_performance',
    operation: 'getAnalyticPerformance',
    description:
      'Listing-level performance, one row per listing that was active in the period or sold in it (grouped listings ' +
      'roll up to the parent): channels and their status, views and favorites (summed over channels that report ' +
      'them; null when none do), offers received and conversations started IN the period, units sold, net sales and profit, margin, days to sell, ' +
      'whether cost is known, and a 0-100 healthScore (35 engagement vs your own category median, 25 freshness falling ' +
      'to 0 at 120 days live, 20 price vs your own comps, 20 listing quality; sold = 100) and sellProbability, the ' +
      '0-1 chance a live listing sells in the next 30 days (null when sold, ended or live nowhere). Paged. Use for "what is not ' +
      'selling", "best margin listings", "stale stock to relist"; then get_item_analytics on a row. Sales with no ' +
      `listing are counted in unlinkedSales. ${READING_NOTES} analytics:read.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...ANALYTICS_FILTER_PROPS,
        status: {
          type: 'string',
          enum: ['all', 'active', 'sold', 'unsold', 'ended'],
          description: 'all (default); active = live now; sold = sold in the period; unsold = listed at least minDays with no completed sale; ended = delisted unsold.',
        },
        q: { type: 'string', description: 'Title, SKU or brand contains.' },
        sort: {
          type: 'string',
          enum: ['lastActivity', 'title', 'price', 'daysListed', 'views', 'favorites', 'offers', 'unitsSold', 'netSales', 'netProfit', 'margin', 'daysToSell', 'health'],
          description: 'Order: lastActivity (default), title, price = current ask, daysListed, views, favorites, offers, unitsSold, netSales, netProfit, margin = marginRate, daysToSell, health = healthScore.',
        },
        dir: { type: 'string', enum: ['asc', 'desc'], description: 'desc (default) = biggest / newest first; asc to find the weakest.' },
        page: { type: 'integer', minimum: 1, description: '1-indexed page (default 1); page.total in the response is the row count.' },
        size: { type: 'integer', enum: [25, 50, 100], description: 'Rows per page: 25, 50 (default) or 100.' },
        minDays: { type: 'integer', minimum: 0, description: 'With status=unsold: minimum days listed. Default 0.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/analytics/performance', analyticsQuery(args, ['status', 'q', 'sort', 'dir', 'page', 'size', 'minDays'])),
  },
  {
    name: 'get_item_analytics',
    operation: 'getAnalyticItemByListingId',
    description:
      'Everything about ONE listing: each channel with status, price gap to the master price, views, favorites, ' +
      'impressions and CTR where the marketplace reports them (viewsSemantics says how: lifetime, rolling7d, rolling30d, clicks or ' +
      'none), offers and conversations; the merged timeline (newest first, up to 300 events); engagement over time; ' +
      'price history and drops; own and market comps; the money waterfall (actual when sold, projected at the current ' +
      'ask on the cheapest-fee channel when unsold); days on market vs the category median; offers; messages; ' +
      'experiments it is in; suggestions (item.markdown-suggested and item.low-probability among them); and prediction: ' +
      'sellProbability30d, its basis, your markdown curve for the category (price band vs the sold median -> chance ' +
      'to sell in 30 days) and a suggested markdown. Use after list_item_performance. Money in CENTS. A listing that is not ' +
      'yours is not found. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'A listings.id you own (from list_item_performance or list_listings).' },
        tz: ANALYTICS_FILTER_PROPS.tz,
      },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/analytics/items/${enc(String(args.listingId))}`, analyticsQuery(args)),
  },
  {
    name: 'compare_listings',
    operation: 'getAnalyticCompare',
    description:
      'Compare 2-4 of your listings side by side: price, photo count, title and description length, quality score, ' +
      'channels, days listed, views, favorites, offers, favoriteRate (favorites / views), viewToOfferRate (offers / ' +
      'views), views per day, outcome; engagement curves aligned by age or calendar; the fields that differ; and tests ' +
      'of the first listing (A) against each other. These tests are OBSERVATIONAL (the listings differ in more than one ' +
      'way) and need at least 100 views per listing and 5 events for rates, 7 exposure days for per-day counts, else ' +
      'verdict "insufficient". To test one change properly, create_experiment. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 2,
          maxItems: 4,
          description: '2-4 listing ids; the first is A, the baseline every other is tested against.',
        },
        align: {
          type: 'string',
          enum: ['age', 'calendar'],
          description: 'age (default) = curves by day since each was first listed (fair for listings of different ages); calendar = by date.',
        },
        platform: { type: 'string', description: 'Restrict engagement to one channel (platform id). Omit for all channels.' },
        tz: ANALYTICS_FILTER_PROPS.tz,
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/compare', analyticsQuery(args, ['ids', 'align', 'platform'])),
  },
  {
    name: 'compare_marketplaces',
    operation: 'getAnalyticMarketplace',
    description:
      'Every marketplace side by side for "where should I list / which channel earns most": per platform the ' +
      'connected flag, active and stale (live over 90 days) listings, and metrics netSales, netProfit, unitsSold, asp, ' +
      'takeRate, marginRate, shippingSubsidy (shipping cost minus shipping charged), medianDaysToSell, sellThroughRate ' +
      '(sold on this channel), cancelRate, returnRate, offerAcceptRate, avgOfferPctOfAsk, viewsPerListingDay and ' +
      'favoriteRate, each with a delta. Views exist only where the marketplace reports them (viewsSemantics). With vs ' +
      '= 2-3 platforms, a head-to-head over the listings live on all of them: where they sold, realized price vs ask, ' +
      `days to sell and net per sale. ${READING_NOTES} analytics:read.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...ANALYTICS_FILTER_PROPS,
        vs: { type: 'array', items: { type: 'string' }, maxItems: 3, description: '2-3 platform ids for the head-to-head.' },
        sort: { type: 'string', enum: MARKETPLACE_SORTS, description: 'One of the metric keys above. Default netSales.' },
        dir: { type: 'string', enum: ['asc', 'desc'], description: 'desc (default) or asc.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/marketplaces', analyticsQuery(args, ['vs', 'sort', 'dir'])),
  },
  {
    name: 'get_marketplace_analytics',
    operation: 'getAnalyticMarketplaceByPlatform',
    description:
      'ONE marketplace in depth: its compare_marketplaces row, the money series (net sales, profit, units, fees), the ' +
      'fee breakdown (fees, shipping cost and charged, refunds, COGS), the days-to-sell histogram, price realization ' +
      '(sale / last ask in buckets), top categories and items, the 10 oldest live listings with low engagement (at ' +
      'risk), a day-of-week by hour sales heatmap in tz, and offer stats. Money in CENTS. An unknown platform id is not ' +
      'found. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'The platform id, e.g. ebay, poshmark, mercari, depop.' },
        ...ANALYTICS_FILTER_PROPS,
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/analytics/marketplaces/${enc(String(args.platform))}`, analyticsQuery(args)),
  },
  {
    name: 'analytics_offers',
    description:
      'Offers analytics for "are my offers working / what discount should I take": offers received (from buyers) ' +
      'and sent (to likers, watchers and buyers in a conversation, one per listing and marketplace), accepted, ' +
      'declined, countered, expired and open; offerAcceptRate (accepted / answered or expired), avgOfferPctOfAsk, ' +
      'offerConvertRate (offers that became a completed sale of the same listing on the same marketplace within 14 ' +
      'days / offers received), offerGrossSales and offerNetProfit (those sales, net by the Books formula) and ' +
      'offerDiscountGiven (how far below the ask they closed), each with a delta; a series; the split by marketplace ' +
      '(with median response minutes); bySource = who answered: manual (the seller), workflow (one row per ' +
      'workflowId), rule, detected_event, marketplace (answered on the marketplace or before Crossly recorded who), ' +
      'expired, open; discountBands by discount from ask (0-5%, 5-10%, 10-15%, 15-20%, 20-30%, 30%+) and bestBand, ' +
      `the band earning the most net per offer with at least 5 answered offers. ${READING_NOTES} analytics:read.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...ANALYTICS_FILTER_PROPS,
        platform: { type: 'string', description: 'Only this marketplace: a platform id, e.g. ebay, poshmark, mercari.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/offers', analyticsQuery(args, ['platform'])),
  },
  {
    name: 'get_niche_analytics',
    operation: 'getAnalyticSegment',
    description:
      'Niches: your sales split along one dimension (category, brand, size, price band, age band and more) to answer ' +
      '"what should I source more of / stop buying". Per segment: listed and active counts, units sold, the sell-through ' +
      'cohort, median days to sell, net sales and profit, margin, ROI, ASP, average discount from ask and share. Rows ' +
      'with fewer than minN items are flagged lowSample and never called a winner or loser: do not recommend from them. ' +
      `Beyond 50 rows the rest roll into "other". ${METRIC_DEFINITIONS} analytics:read.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...ANALYTICS_FILTER_PROPS,
        dim: { type: 'string', enum: SEGMENT_DIMS, description: `${DIM_DESCRIPTION} Default category.` },
        sort: {
          type: 'string',
          enum: SEGMENT_SORTS,
          description:
            'netSales (default), netProfit, unitsSold, sellThrough (cohort rate), medianDaysToSell, marginRate (alias margin), ' +
            'roi, asp, listedCount, activeCount, share (of net sales) or label (alphabetical).',
        },
        dir: { type: 'string', enum: ['asc', 'desc'], description: 'desc (default) or asc.' },
        minN: { type: 'integer', minimum: 1, description: 'Minimum items for a segment to count (default 3).' },
        q: { type: 'string', description: 'Segment label contains.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/segments', analyticsQuery(args, ['dim', 'sort', 'dir', 'minN', 'q'])),
  },
  {
    name: 'get_niche_detail',
    operation: 'getAnalyticSegmentByKey',
    description:
      'ONE niche in depth (a row from get_niche_analytics): its row, the series, the split by marketplace, the ' +
      'days-to-sell histogram, sell-through by price band, top items and the 10 oldest unsold listings in it. Money in ' +
      'CENTS. A key with no data under the current filters (or an unknown dim) is a 404: re-read get_niche_analytics ' +
      'with the same filters and pick a key from it. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        dim: { type: 'string', enum: SEGMENT_DIMS, description: DIM_DESCRIPTION },
        key: { type: 'string', description: "The segment's key from a get_niche_analytics row (not its label)." },
        ...ANALYTICS_FILTER_PROPS,
      },
      required: ['dim', 'key'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/analytics/segments/${enc(String(args.dim))}/${enc(String(args.key))}`, analyticsQuery(args)),
  },
  {
    name: 'get_inventory_analytics',
    operation: 'getAnalyticInventory',
    description:
      'Unsold stock for "what is sitting / how much cash is tied up": aging buckets by days since first listed ' +
      '(unlisted, under 7, 7-30, 30-90, over 90) with items, units, known cost (items without a cost counted ' +
      'separately, never as $0), listed value (lowest live price) and market value where linked; the 20 listings most ' +
      'in need of attention; shelf value over time from nightly snapshots (reconstructed days flagged); the sell-through ' +
      'cohort at the chosen maturity; listed vs sold velocity; and data health. Labels, platforms and category filter ' +
      'the items; the range drives velocity and the cohort. Money in CENTS. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ANALYTICS_FILTER_PROPS,
        maturity: {
          type: 'integer',
          enum: [30, 60, 90],
          description: 'Days an item has to sell within to count as sold in the cohort: 30 (default), 60 or 90.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/inventory', analyticsQuery(args, ['maturity'])),
  },
];
