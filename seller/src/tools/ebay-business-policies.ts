/**
 * eBay Business Policies per eBay connection (/v1/connections/:accountId/ebay-business-policies, SDK
 * `ebayBusinessPolicies`): eBay refuses Inventory API listings (errorId 20403) from an account that is not opted into
 * Business Policies. Status off / turning_on / on, and the one-click opt-in.
 *
 * No `operation` yet: the v1 routes are new and the generated operation table picks them up on the next `generate`.
 */
import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const ACCOUNT_ID = { type: 'string', description: 'The eBay OAuth connection id (list_connections).' } as const;

const path = (args: Record<string, unknown>) =>
  `/v1/connections/${encodeURIComponent(String(args.accountId))}/ebay-business-policies`;

export const ebayBusinessPoliciesTools: ToolDef[] = [
  {
    name: 'get_ebay_business_policies',
    description:
      'Whether an eBay account uses Business Policies: status off (eBay refuses listings), turning_on (opt-in sent; eBay can ' +
      'take up to 24 h) or on; whether Crossly set up its shipping, return and payment policies; and how many eBay publishes ' +
      'are waiting for it (they go live on their own once it is on).',
    inputSchema: {
      type: 'object',
      properties: { accountId: ACCOUNT_ID },
      required: ['accountId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(path(args)),
  },
  {
    name: 'turn_on_ebay_business_policies',
    description:
      'Turn on eBay Business Policies for an eBay account (opts it into SELLING_POLICY_MANAGEMENT). eBay can take up to 24 h; ' +
      'Crossly then sets up a shipping, return and payment policy and publishes the eBay listings that were waiting. Already ' +
      'on or turning on: no change. Fails with 409 when the connection lacks the permission (reconnect eBay). Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { accountId: ACCOUNT_ID, ...IDEMPOTENCY_PROP },
      required: ['accountId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`${path(args)}/turn-on`, {}, args.idempotencyKey as string | undefined),
  },
];
