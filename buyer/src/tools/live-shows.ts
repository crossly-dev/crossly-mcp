import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Live shows (W8a), the buyer side: lineup, "sold here" replay moment, one
 * box per show, gifts sent. The seller side stays in the seller MCP server.
 * Dispatches through a function declared above the array, so the v1-parity
 * scanner cannot cross actions.
 */

const enc = encodeURIComponent;
const need = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required for this action`);
  return enc(v);
};

function buyerLive(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; streamId?: string; purchaseId?: string };
  switch (a.action) {
    case 'lineup': return apiGet(`/v1/buyer/live-streams/${need(a.streamId, "streamId")}/lineup`);
    case 'moment': return apiGet(`/v1/buyer/purchases/${need(a.purchaseId, "purchaseId")}/live-moment`);
    case 'shipments': return apiGet('/v1/buyer/live-shipments');
    case 'gifts_sent': return apiGet('/v1/buyer/gifts/sent');
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

export const liveShowTools: ToolDef[] = [
  {
    name: 'live_show_buyer',
    description: "Buyer side of live shows: lineup lists what a show will sell, in order, with prices and availability; moment says which show a purchase was bought in and the offset in seconds into its replay where it sold (null if not bought live); shipments lists the buyer's one-box-per-show shipments (postage charged once, the rest refunded when it ships); gifts_sent lists items sent as gifts with teaser/opened/thank-you status. Needs buyer:catalog:read (lineup) or buyer:orders:read.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['lineup', 'moment', 'shipments', 'gifts_sent'], description: 'lineup: a show’s items in order. moment: where a purchase sold in a replay. shipments: your show boxes. gifts_sent: gifts you sent.' },
        streamId: { type: 'string', description: 'lineup: the live show id.' },
        purchaseId: { type: 'string', description: 'moment: the purchase id (from your orders).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => buyerLive(args),
  },
];
