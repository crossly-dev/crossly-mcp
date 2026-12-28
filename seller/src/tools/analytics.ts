import { apiGet } from '../api.js';
import { ANALYTICS_BENCHMARK_TOOL_DEFS } from './analytics/benchmarks.js';
import { ANALYTICS_DEPTH_TOOL_DEFS } from './analytics/depth.js';
import { ANALYTICS_EXPERIMENT_TOOL_DEFS } from './analytics/experiments.js';
import { ANALYTICS_GOAL_TOOL_DEFS } from './analytics/goals.js';
import { ToolDef } from './types.js';

/**
 * Seller analytics. The overhaul's page tools (overview, item performance, item deep-dive, compare, marketplaces,
 * niches, inventory) live in analytics/depth.ts and the A/B experiment tools in analytics/experiments.ts and the goal tools in analytics/goals.ts; all are
 * spread in here so registry.ts keeps one `analyticsTools` entry. The rolling-window tools below read the same
 * overview service (docs/ANALYTICS-API.md §9, B49), so every analytics tool reports one set of numbers.
 */
export const analyticsTools: ToolDef[] = [
  ...ANALYTICS_DEPTH_TOOL_DEFS,
  ...ANALYTICS_EXPERIMENT_TOOL_DEFS,
  ...ANALYTICS_GOAL_TOOL_DEFS,
  ...ANALYTICS_BENCHMARK_TOOL_DEFS,
  {
    name: 'get_analytics_summary',
    operation: 'getAnalyticSummary',
    view: 'sales',
    description:
      'Headline KPIs for the last N calendar days (today included, default 30, max 365), the same numbers as ' +
      'get_analytics_overview: sales = completed sales plus sales whose details are pending (pendingDetailsCount, no ' +
      'money yet), revenue = net sales (gross minus refunds) and fees = marketplace fees, both in DOLLARS, plus ' +
      'netSalesCents / feesCents / netProfitCents in CENTS. For deltas, cohorts and insights use ' +
      'get_analytics_overview instead. Never sum list_sales pages yourself.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 30,
          description: 'Calendar days back, today included. 7=week, 30=month, 90=quarter, 365=year.',
        },
        tz: { type: 'string', description: "IANA time zone for the calendar days, e.g. America/New_York. Default UTC." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/summary', { days: args.days, tz: args.tz }),
  },
  {
    name: 'get_analytics_by_platform',
    operation: 'getAnalyticByPlatform',
    description:
      'Completed sales, revenue (net sales), fees and net profit by platform for the last N calendar days (DOLLARS, ' +
      'plus *Cents twins and share). fees are the real marketplace fees of the completed sales; pendingDetailsCount is ' +
      'the count of that platform\'s sales still waiting on details (no money yet). For take rate, days to sell, ' +
      'sell-through and offers per channel use compare_marketplaces.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 30,
          description:
            'Calendar days back, today included (in tz, default UTC). Default 30, clamped to 365. 7=week, ' +
            '90=quarter, 365=year. revenue/fees/netProfit in the response are DOLLARS (decimal); the *Cents fields are CENTS.',
        },
        tz: { type: 'string', description: "IANA time zone for the calendar days, e.g. America/New_York. Default UTC." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/by-platform', { days: args.days, tz: args.tz }),
  },
  {
    name: 'get_analytics_timeseries',
    operation: 'getAnalyticTimesery',
    view: 'sales',
    description:
      'Completed sales and revenue (net sales, DOLLARS) over the last N calendar days, one zero-filled row per ' +
      'calendar day (even for 365 days): { day (YYYY-MM-DD in tz), sales, revenue, netSalesCents, netProfitCents }; ' +
      "`granularity` is always 'day'. For weekly or monthly buckets use get_analytics_overview (series).",
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 30,
          description:
            'Calendar days back, today included (in tz, default UTC). Default 30, clamped to 365. Days with no ' +
            'sales are returned as zero rows. `revenue` is DOLLARS.',
        },
        tz: { type: 'string', description: "IANA time zone for the calendar days, e.g. America/New_York. Default UTC." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/timeseries', { days: args.days, tz: args.tz }),
  },
  {
    name: 'get_analytics_dashboard',
    operation: 'getAnalyticDashboard',
    description:
      "Composite dashboard payload — 20+ aggregates rolled into one response: revenue/profit/soldCount/avgPrice " +
      "(current + previous + pctChange), sellThroughRate, avgDaysToSell, salesByPlatform, avgSalePriceByPlatform, " +
      "revenueByDay, topCategories, topSubcategories, topBrands, top5ItemsByRevenue, recentSales, availableLabels. " +
      "Use this for the home dashboard view rather than fanning out across 20 separate analytics calls. " +
      "Range: 7d/30d/90d/1y/custom (with startDate+endDate for custom). Comma-separated `labels` filters by inventory label.",
    inputSchema: {
      type: 'object',
      properties: {
        range: {
          type: 'string',
          enum: ['7d', '30d', '90d', '1y', 'custom'],
          default: '30d',
          description:
            'Which window the "current" numbers cover. Preset buckets all run from midnight N days ago to now: ' +
            '"7d"=last 7 days, "30d"=last 30 (default), "90d"=last 90, "1y"=last 365 days (a rolling year, NOT a ' +
            'calendar year — use get_analytics_bookkeeping for that). "custom" uses startDate+endDate instead. ' +
            'Whatever the window, the server also computes the equally-long period immediately before it and returns ' +
            'it as the `previous`/`pctChange` half of each KPI.',
        },
        startDate: {
          type: 'string',
          description:
            'First day of a custom window, YYYY-MM-DD (any Date-parseable string works). INCLUSIVE — snapped down to ' +
            '00:00:00 local server time. Only read when range="custom", and BOTH startDate and endDate must be ' +
            'present or the server silently falls back to the 30-day window.',
        },
        endDate: {
          type: 'string',
          description:
            'Last day of a custom window, YYYY-MM-DD. INCLUSIVE — snapped up to 23:59:59.999 local server time, so ' +
            'sales made that day are counted. Only read when range="custom", and requires startDate alongside it.',
        },
        labels: {
          type: 'string',
          description:
            'Comma-separated inventory labels (e.g. "thrift,consignment"). Restricts every KPI to sales whose ' +
            'inventory item carries AT LEAST ONE of them (OR, not AND). Omit for all sales. The valid values for ' +
            'this seller come back as `availableLabels` in the response.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/analytics/dashboard', {
        range: args.range,
        startDate: args.startDate,
        endDate: args.endDate,
        labels: args.labels,
      }),
  },
  {
    name: 'get_analytics_today',
    operation: 'getAnalyticToday',
    view: 'today',
    title: "Today's to-do counts and activity streak",
    description:
      "Use this when the seller asks what needs doing today. Returns counts only, read from the seller's own " +
      'Crossly account: checklist { ordersToShip, unreadMessages, listingsStaleEnoughToRelist, draftsWaiting }, ' +
      'streak { current, longest, lastActiveDate } in days, and activitySparkline, the activity count for each of ' +
      'the last 14 days. It takes no input, changes nothing and returns no message text or buyer details.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/analytics/today'),
  },
  {
    name: 'get_analytics_items',
    operation: 'getAnalyticItem',
    description:
      "Per-item P&L for sold inventory — paginated, sortable. Each row carries { saleId, platform, itemTitle, " +
      "itemBrand, itemSku, salePrice, platformFee, shippingCost, costOfGoods, netProfit, marginPct, daysToSell, " +
      "detectedAt }. Use this for 'show me my best/worst margin items' or P&L drilldowns.",
    inputSchema: {
      type: 'object',
      properties: {
        page: {
          type: 'integer',
          minimum: 1,
          default: 1,
          description:
            '1-indexed page number (default 1). Increment to walk the next page; `total` in the response is the full ' +
            'row count, so the last page is ceil(total / limit). There is no date filter here — this walks ALL sold ' +
            'items ever, newest first by default.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 20,
          description: 'Rows per page, 1-100. Default 20 (note: NOT the 25 most other list tools use).',
        },
        sortBy: {
          type: 'string',
          enum: ['salePrice', 'costOfGoods', 'netProfit', 'margin', 'platform', 'daysToSell', 'detectedAt'],
          default: 'detectedAt',
          description:
            'Which column orders the page. "salePrice"=what the buyer paid (DOLLARS); "costOfGoods"=snapshot COGS ' +
            'for the item (DOLLARS); "netProfit"=sale − platform fee − shipping − COGS, derived live (DOLLARS); ' +
            '"margin"=netProfit as a PERCENT of salePrice, so it ranks small cheap wins alongside big ones; ' +
            '"platform"=alphabetical by marketplace; "daysToSell"=days between the inventory item being created and ' +
            'the sale being detected; "detectedAt"=when the sale was detected (default — i.e. most recent first).',
        },
        sortOrder: {
          type: 'string',
          enum: ['asc', 'desc'],
          default: 'desc',
          description:
            'Direction for sortBy. "desc" (default) = biggest/newest first — best-margin or most-recent items. ' +
            '"asc" = smallest/oldest first, which is how you find the loss-makers and the slowest movers.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/analytics/items', {
        page: args.page,
        limit: args.limit,
        sortBy: args.sortBy,
        sortOrder: args.sortOrder,
      }),
  },
  {
    name: 'get_analytics_bookkeeping',
    operation: 'getAnalyticBookkeeping',
    description:
      "Monthly P&L + per-platform breakdown for a calendar year. Returns { year, monthlyPL: [{ month, revenue, " +
      "cogs, platformFees, shippingCosts, netProfit }] x12, annualTotals: {...}, platformBreakdown: [{ platform, " +
      "revenue, count, platformFees, netProfit }] }. Designed for tax-time + accounting exports.",
    inputSchema: {
      type: 'object',
      properties: {
        year: { type: 'integer', minimum: 2020, maximum: 2099, description: 'Calendar year. Defaults to current year.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/analytics/bookkeeping', { year: args.year }),
  },
  {
    name: 'get_insights_by_platform',
    operation: 'listInsightByPlatform',
    description:
      "Platform velocity + margin over the last 90 calendar days, from the Marketplaces service. Returns { data: " +
      "[{ platform, sales (completed units), gross_cents (net sales, CENTS), avg_days_to_sale (the MEDIAN days from " +
      "listed to sold), avg_sale_cents (ASP), net_cents (net sales minus the real marketplace fee sum, CENTS), net_profit_cents }] }, highest " +
      "net_cents first. For any other window or more metrics use compare_marketplaces.",
    inputSchema: {
      type: 'object',
      properties: {
        tz: { type: 'string', description: "IANA time zone for the calendar days, e.g. America/New_York. Default UTC." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/insights/by-platform', { tz: args.tz }),
  },
  {
    name: 'analytics_automation_impact',
    description:
      "What each workflow (automation) EARNED over the last `days` (7, 30, 90 or 365; default 30). Returns { window, " +
      "workflows: [{ workflowId, name, active, templateId, runs, touches, touchesByAction, attributedOrders, " +
      "directOrders, attributedRevenueCents, attributedNetProfitCents, offersAccepted, cost: { adSpendCents, credits } }], " +
      "totals }, best earners first. A completed sale is credited to the workflow whose share / relist / bump / price " +
      "change / offer / crosspost / boost touched its listing last within 7 days before the sale; an offer the workflow " +
      "accepted wins (direct). Money is CENTS. Pass workflowId for that workflow alone plus a daily series.",
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', enum: [7, 30, 90, 365], description: 'Look-back window in days. Default 30.' },
        workflowId: { type: 'string', description: "One workflow's impact plus its daily series." },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      typeof args.workflowId === 'string' && args.workflowId
        ? apiGet(`/v1/analytics/automation/${encodeURIComponent(args.workflowId)}`, { days: args.days })
        : apiGet('/v1/analytics/automation', { days: args.days }),
  },
];
