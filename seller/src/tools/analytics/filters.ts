/**
 * The analytics filter arguments every analytics-overhaul tool shares (the AnalyticsQuery grammar of
 * docs/ANALYTICS.md §2.2, parsed server-side by @crosslister/shared/analytics), and the metric definitions the tool
 * descriptions quote (docs/ANALYTICS.md §5, `METRICS` in shared). One wording, so every tool defines a metric the
 * way the dashboard's (i) popovers do.
 */

export const ANALYTICS_FILTER_PROPS = {
  range: {
    type: 'string',
    enum: ['7d', '30d', '90d', '1y', 'ytd', 'all', 'custom'],
    description:
      'Reporting window ending today (in tz): 7d, 30d (default), 90d, 1y = last 365 days, ytd = since Jan 1, all = everything, ' +
      'custom = from..to. Granularity follows the length: daily up to 31 days, weekly up to 190, monthly beyond.',
  },
  from: { type: 'string', description: 'First day, YYYY-MM-DD, inclusive. Only with range=custom.' },
  to: { type: 'string', description: 'Last day, YYYY-MM-DD, inclusive. Only with range=custom.' },
  compare: {
    type: 'string',
    enum: ['prev', 'yoy', 'none', 'custom'],
    description:
      'What each delta compares against: prev = the same-length window just before (default), yoy = the same dates a year ' +
      'earlier, none = no deltas, custom = cmpFrom..cmpTo.',
  },
  cmpFrom: { type: 'string', description: 'Comparison first day, YYYY-MM-DD. Only with compare=custom.' },
  cmpTo: { type: 'string', description: 'Comparison last day, YYYY-MM-DD. Only with compare=custom.' },
  labels: {
    type: 'array',
    items: { type: 'string' },
    description: 'Only items carrying at least one of these inventory labels (OR).',
  },
  platforms: {
    type: 'array',
    items: { type: 'string' },
    description: 'Only these platform ids (e.g. ["ebay","poshmark"]).',
  },
  category: { type: 'string', description: 'Only this canonical main-category key.' },
  brand: { type: 'string', description: 'Only this brand.' },
  tz: {
    type: 'string',
    description: "IANA time zone for day boundaries, e.g. America/New_York. Default UTC: pass the seller's zone for daily numbers.",
  },
} as const;

const FILTER_KEYS = Object.keys(ANALYTICS_FILTER_PROPS);

/** Query params from tool args: the filter keys plus `extra` keys, arrays joined by commas, empties dropped. */
export function analyticsQuery(args: Record<string, unknown>, extra: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of [...FILTER_KEYS, ...extra]) {
    const v = args[k];
    const value = Array.isArray(v) ? v.filter((x) => x !== '' && x != null).join(',') : v;
    if (value === undefined || value === null || value === '') continue;
    out[k] = value;
  }
  return out;
}

/** How to read every analytics number: units, deltas, sample guards. Appended to the overview-style descriptions. */
export const READING_NOTES =
  'Money is integer CENTS (netSalesCents 1999 = $19.99); rates are fractions 0-1. Each KPI is { value, n, delta }: ' +
  'delta.state is up/down/flat, "new" (previous was 0, never +100%), "insufficient" (sample too small: amounts under $20, ' +
  'counts under 5, rates under 10 per side, days under 5 sales) or "none"; rates move in percentage points (delta.pp), ' +
  'never relative %. Only completed sales carry money: sales whose details are still pending are counted in ' +
  'health.detailsPendingSales and never shown as $0. Check health (cost coverage, estimated fees, non-USD) before ' +
  'stating margins.';

/** The metric definitions (docs/ANALYTICS.md §5), quoted in tool descriptions. */
export const METRIC_DEFINITIONS =
  'netSales = gross sale price minus refunds, completed sales only. netProfit = net sales minus marketplace fees, ' +
  'shipping cost and cost of goods. marginRate = netProfit / netSales. takeRate = fees / netSales. asp = netSales / ' +
  'unitsSold. roi = netProfit / cogs over sales with a known cost (reported with n). Days to sell runs from the sold ' +
  "channel's listed date (else first listed, else created) to the sale; median and p75 are reported, never the mean. " +
  'Sell-through is a cohort: of the items first listed in the window, the share sold within the maturity (30 days by ' +
  'default); items too young to have had the chance are "immature" and left out of the rate.';
