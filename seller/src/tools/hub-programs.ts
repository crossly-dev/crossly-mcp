/**
 * Hub setup checklists and Analytics → Programs over /v1 (docs/TRADE-PLATFORM.md §B).
 *
 *   get_hub_setup             GET /v1/hub/setup/{section}            storefronts:read
 *   get_program_analytics     GET /v1/analytics/programs/{program}   analytics:read
 *   get_hub_capabilities      GET /v1/hub/capabilities               storefronts:read
 */
import { apiGet } from '../api.js';
import type { ToolDef } from './types.js';

const enc = encodeURIComponent;

const SECTIONS = [
  'storefront',
  'wholesale',
  'ads',
  'rentals',
  'funding',
  'world',
  'vault',
  'discounts',
  'drops',
  'events',
  'market',
  'payouts',
];

/** ANALYTICS_PROGRAM_IDS (shared/hub-programs.ts), the route's enum: `worlds`, not `world` (that was a 400). */
const PROGRAMS = [
  'wholesale',
  'ads',
  'rentals',
  'branding',
  'events',
  'drops',
  'discounts',
  'market',
  'worlds',
  'funding',
  'vault',
  'team',
  'referrals',
  'developer-apps',
  'live',
  'marketing',
];

export const hubProgramsTools: ToolDef[] = [
  {
    name: 'get_hub_capabilities',
    description:
      'What is usable in the Hub right now, read from real state: funding (live = the funding pool can lend, hasLine, ' +
      "the pool sentence when it cannot, and the seller's notify-me entry), staking (live = funding-pool deposits " +
      'open, hasPosition), invoiceAdvance.live (an advance can be drawn against a wholesale invoice) and decor.live ' +
      '(showroom decor provisioned). Check it before offering to apply for funding, stake or draw an invoice advance: ' +
      'when a surface is off, say so plainly and offer join_funding_waitlist for funding. storefronts:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/hub/capabilities'),
  },
  {
    name: 'get_hub_setup',
    operation: 'getHubSetup',
    description:
      "A Hub section's setup checklist for the current store: each step (id, label), whether it is done and the " +
      'Crossly page that completes it, plus `complete` when every step is done. Steps are derived from what exists ' +
      '(a catalog, a campaign, a payout account), never stored. Use for "what is left to set up for wholesale / ads ' +
      '/ my storefront". storefronts:read.',
    inputSchema: {
      type: 'object',
      properties: { section: { type: 'string', enum: SECTIONS, description: 'The Hub section.' } },
      required: ['section'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/hub/setup/${enc(String(args.section))}`),
  },
  {
    name: 'get_program_analytics',
    operation: 'getAnalyticProgram',
    description:
      "One program's report over a date range (default the last 30 days, at most 366): KPIs (value + unit: cents, " +
      'count, rate 0-1, days or ratio), a daily trend, and a breakdown table (wholesale: top trade buyers; ads: ' +
      'campaigns; rentals: items; branding; events; drops; discounts: codes; market: submissions; worlds: most ' +
      'looked-at items; funding: draws and repayments; ' +
      'vault: holdings by value, plus `tables` units by location and grading by grader with spend and ' +
      'turnaround; team: teammates; referrals; developer-apps: apps; live: shows with viewers, sales, net and tips; marketing: campaigns and flows with sent, open and click rates and attributed revenue) plus notes on what a figure ' +
      'covers. Money in integer CENTS. Use for "how did my ads / rentals / drops do last month". analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        program: { type: 'string', enum: PROGRAMS, description: 'The program.' },
        from: { type: 'string', description: 'First UTC day, YYYY-MM-DD. Default 29 days before `to`.' },
        to: { type: 'string', description: 'Last UTC day, YYYY-MM-DD. Default today.' },
      },
      required: ['program'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/analytics/programs/${enc(String(args.program))}`, { from: args.from, to: args.to }),
  },
];
