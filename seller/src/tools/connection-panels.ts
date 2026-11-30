/**
 * A marketplace account's settings panels (/v1/connections/:accountId/settings/:panelId, SDK `connectionPanels`):
 * the account defaults new listings get at publish where they do not set them. Panel ids and fields are shared
 * connection-panels/fields.ts.
 *
 * No `operation` yet: the v1 routes are new and the generated operation table (src/generated, from the API's
 * OpenAPI emit) picks them up on the next `generate` run; then each tool names its operationId.
 */
import { apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const PANEL_IDS = [
  'offer_defaults',
  'mercari_smart_pricing',
  'ebay_offers_and_policies',
  'poshmark_listing_defaults',
  'bump_defaults',
  'whatnot_defaults',
] as const;

const ACCOUNT_ID = {
  type: 'string',
  description:
    'The marketplace account id: a browser-session account id (list_accounts) or an OAuth / key connection id (list_connections).',
} as const;

const PANEL_ID = {
  type: 'string',
  enum: PANEL_IDS,
  description:
    'Which panel. offer_defaults: accept offers + auto-accept / auto-decline lines as % of net payout, never under the offer floor ' +
    '(Poshmark, Mercari, Depop, Grailed, Whatnot, OfferUp, Facebook). mercari_smart_pricing: Mercari Smart Pricing default and floor %. ' +
    'ebay_offers_and_policies: eBay Best Offer defaults (same fields as offer_defaults) + globalShipping. ' +
    'poshmark_listing_defaults: nwtDefault, addToBoutique, discountedShipping. bump_defaults: cadence (sets up the bump workflow; ' +
    'Mercari, Depop, Grailed). whatnot_defaults: saleMode, shippingProfileId. An account only has the panels of its marketplace (404 otherwise).',
} as const;

const enc = encodeURIComponent;
const panelPath = (args: Record<string, unknown>) => `/v1/connections/${enc(String(args.accountId))}/settings/${enc(String(args.panelId))}`;

export const connectionPanelsTools: ToolDef[] = [
  {
    name: 'get_connection_panel',
    description:
      "Read one of a marketplace account's settings panels: every field's saved value, else its default, plus what the server " +
      'recorded (the bump workflowId, the eBay policy import count and time).',
    inputSchema: {
      type: 'object',
      properties: { accountId: ACCOUNT_ID, panelId: PANEL_ID },
      required: ['accountId', 'panelId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(panelPath(args)),
  },
  {
    name: 'set_connection_panel',
    description:
      "Change some fields of a marketplace account's settings panel. Only the fields sent change; null puts a field back to its " +
      'default. Percent fields are whole numbers 1-100; the auto-decline line must sit below the auto-accept line. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: ACCOUNT_ID,
        panelId: PANEL_ID,
        values: {
          type: 'object',
          description:
            'Field → value, e.g. {"acceptOffers": true, "autoAcceptPercent": 90, "autoDeclinePercent": 60} or {"cadence": "daily"}. ' +
            'Read the panel first (get_connection_panel) for its field names.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['accountId', 'panelId', 'values'],
      additionalProperties: false,
    },
    handler: (args) => apiPatch(panelPath(args), args.values ?? {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'run_connection_panel_action',
    description:
      "Run a settings panel's action. sync_business_policies (panel ebay_offers_and_policies, an eBay connection): import every " +
      'eBay shipping, return and payment policy as a Crossly policy; ones Crossly made or already imported are skipped. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: ACCOUNT_ID,
        panelId: PANEL_ID,
        actionId: {
          type: 'string',
          enum: ['sync_business_policies'],
          description: 'sync_business_policies: import the eBay account’s business policies as Crossly policies.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['accountId', 'panelId', 'actionId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`${panelPath(args)}/actions/${enc(String(args.actionId))}`, {}, args.idempotencyKey as string | undefined),
  },
];
