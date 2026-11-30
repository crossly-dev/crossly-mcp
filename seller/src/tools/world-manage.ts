import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Managing your Crossly World presence: the overview, who came to your
 * world shop, the world money ledger, and plots offered for lease on every
 * street. Actions are the property, staff, shift, convention and stall tools.
 */
const windowSchema = {
  type: 'object',
  properties: { days: { type: 'integer', enum: [7, 30, 90], description: 'The window in days (default 30).' } },
  additionalProperties: false,
} as const;

export const worldManageTools: ToolDef[] = [
  {
    name: 'get_world_manage_overview',
    operation: 'getWorldManageOverview',
    description: 'Your Crossly World at a glance: your shop and its addresses, plots you own or rent, staff and shifts, conventions, pop-up stalls, 30-day visitors and world money in and out. Amounts in cents.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/world/manage/overview`, {}),
  },
  {
    name: 'get_world_shop_visitors',
    operation: 'getWorldManageVisitor',
    description: 'Who came to your Crossly World shop over 7, 30 or 90 days: the funnel (visitors, opened an item, checked out, paid, revenue), attention by day, and the most-looked and most-wanted items.',
    inputSchema: windowSchema,
    handler: (args) => apiGet(`/v1/world/manage/visitors`, args as Record<string, unknown>),
  },
  {
    name: 'get_world_money_ledger',
    operation: 'getWorldManageLedger',
    description: 'Your Crossly World money over 7, 30 or 90 days: plot purchases, maintenance, rent, deed sales, staff wages, shifts and stall rent, paid in and out, with totals by kind. Amounts in cents.',
    inputSchema: windowSchema,
    handler: (args) => apiGet(`/v1/world/manage/ledger`, args as Record<string, unknown>),
  },
  {
    name: 'list_world_lease_offers',
    operation: 'listSpatialLeases',
    description: 'Plots offered for lease on every Crossly World street, cheapest first: address, weekly rent and weekly maintenance in cents.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/spatial/leases`, {}),
  },
];
