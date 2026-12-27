import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * QuickBooks Online (Settings › Integrations › QuickBooks), backed by /v1/integrations/quickbooks. Crossly posts the
 * store's marketplace sales into a QuickBooks Online company: by default one Sales Receipt per marketplace per day
 * (an Expense for fees and labels, Refund Receipts, fee-refund Deposits, an optional COGS Journal Entry) against a
 * clearing account. One company per store: every tool takes an optional storefrontId (X-Storefront-Id); omitted =
 * the default store. Connecting is a browser step: get_quickbooks_connect_url returns Intuit's consent page.
 */
const STORE_ONLY = { type: 'object' as const, properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false };
const KEYED = {
  type: 'object' as const,
  properties: { ...IDEMPOTENCY_PROP, ...STOREFRONT_ID_PROP },
  additionalProperties: false,
};

const ROLES = ['sales', 'shippingIncome', 'fees', 'shippingExpense', 'clearing', 'cogs', 'inventoryAsset'] as const;
const POST_TOGGLES: Record<'postFees' | 'postLabels' | 'postRefunds' | 'postFeeCredits', string> = {
  postFees: 'true or false, not a currency amount: post marketplace fees (the Expense fee line). Default true.',
  postLabels: 'Post shipping labels (the Expense label line). Default true.',
  postRefunds: 'Post a Refund Receipt for each refund or cancelled sale. Default true.',
  postFeeCredits:
    'true or false, not a currency amount: post the fee a marketplace gives back on a refund (worked out by Crossly from the share refunded; marketplaces do not report it). Default true; nothing to post while postRefunds is false.',
};
const DOC_STATUSES = ['pending', 'posted', 'failed', 'deleted_in_qbo'] as const;

const withKey = (args: unknown) => {
  const { idempotencyKey, ...rest } = (args ?? {}) as Record<string, unknown> & { idempotencyKey?: string };
  return { idempotencyKey, rest };
};

export const quickbooksTools: ToolDef[] = [
  {
    name: 'get_quickbooks_sync',
    description:
      "The store's QuickBooks Online connection: whether it is configured, the environment (sandbox, production), the status (not_connected, setup, active, revoked), the company (name, country, home currency), the settings (mode, start date, time zone, clearing, COGS, account mapping, paused, excludedMarketplaces, postFees, postLabels, postRefunds, postFeeCredits), last sync and counts, failed and out-of-sync documents, and the last error.",
    inputSchema: STORE_ONLY,
    handler: (args) => storeGet('/v1/integrations/quickbooks', args),
  },
  {
    name: 'get_quickbooks_connect_url',
    description:
      "Intuit's consent URL to open in a browser to connect a QuickBooks Online company for this store. After connecting, the connection is in `setup`: Crossly made or found the default accounts; review them with update_quickbooks_settings, then call start_quickbooks_sync.",
    inputSchema: STORE_ONLY,
    handler: (args) => storeSend('POST', '/v1/integrations/quickbooks/connect-url', args),
  },
  {
    name: 'list_quickbooks_accounts',
    description:
      "The QuickBooks company's active accounts (id, name, fullName, accountType, accountSubType, currency), to map with update_quickbooks_settings.",
    inputSchema: STORE_ONLY,
    handler: (args) => storeGet('/v1/integrations/quickbooks/accounts', args),
  },
  {
    name: 'list_quickbooks_tax_codes',
    description:
      "The QuickBooks company's tax codes (id, name). Companies outside the US pick the exempt / out-of-scope code every line carries (taxCodeId).",
    inputSchema: STORE_ONLY,
    handler: (args) => storeGet('/v1/integrations/quickbooks/tax-codes', args),
  },
  {
    name: 'update_quickbooks_settings',
    description:
      'Change the QuickBooks sync settings. Every field is optional. mode: summary (one Sales Receipt per marketplace per day, the default) or per_order. startDate: YYYY-MM-DD, sales before it are never posted. accounts: role → QuickBooks account id from list_quickbooks_accounts (null clears). paused: true pauses posting (the connection and history stay), false resumes it and the skipped days are posted. excludedMarketplaces: the platform ids whose sales are never posted, the full list each time. postFees, postLabels, postRefunds, postFeeCredits: false stops posting that part (all true by default); a change applies to documents posted from then on, documents already in QuickBooks keep how they were posted. With fees or labels off the clearing account will not match the marketplace payout.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['summary', 'per_order'],
          description:
            'summary = one Sales Receipt per marketplace per day (the default); per_order = one set of documents per sale.',
        },
        startDate: { type: 'string', description: 'YYYY-MM-DD in the time zone.' },
        timezone: { type: 'string', description: 'IANA zone the daily summaries are cut in, e.g. America/New_York.' },
        clearing: {
          type: 'string',
          enum: ['single', 'per_marketplace'],
          description: 'One clearing account, or one per marketplace.',
        },
        postCogs: { type: 'boolean', description: 'Post a COGS journal entry from the recorded item cost.' },
        accounts: {
          type: 'object',
          description: 'Role → QuickBooks account id (or null).',
          properties: Object.fromEntries(
            ROLES.map((r) => [
              r,
              {
                type: ['string', 'null'],
                description: `The QuickBooks account id for the ${r} role, or null to clear it.`,
              },
            ]),
          ),
          additionalProperties: false,
        },
        taxCodeId: {
          type: ['string', 'null'],
          description: 'Companies outside the US: the tax code every line carries.',
        },
        paused: {
          type: 'boolean',
          description:
            'true pauses posting (nothing is posted until resumed); false resumes it and Crossly posts the days it skipped.',
        },
        excludedMarketplaces: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 60,
          description:
            'Platform ids (e.g. "ebay", "poshmark") whose sales are never posted. Send the full list each time; [] posts every marketplace.',
        },
        ...Object.fromEntries(
          Object.entries(POST_TOGGLES).map(([key, description]) => [key, { type: 'boolean', description }]),
        ),
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('PATCH', '/v1/integrations/quickbooks/settings', args),
  },
  {
    name: 'create_quickbooks_default_accounts',
    description:
      'Create the default accounts and items the QuickBooks company is missing (Marketplace Sales, Shipping Income, Marketplace Fees, Shipping Expense, Marketplace Clearing, and the COGS pair) and map them. Accounts already mapped are kept.',
    inputSchema: KEYED,
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return storeSend('POST', '/v1/integrations/quickbooks/accounts/defaults', rest, idempotencyKey);
    },
  },
  {
    name: 'start_quickbooks_sync',
    description:
      "Start syncing with the current settings (setup → active): queues the backfill of every sale since the start date, then Crossly posts daily. Posting writes into the seller's books: confirm the mapping first.",
    inputSchema: KEYED,
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return storeSend('POST', '/v1/integrations/quickbooks/start', rest, idempotencyKey);
    },
  },
  {
    name: 'sync_quickbooks_now',
    description:
      'Sync now: queue a QuickBooks sync (new sales and refunds assigned and posted, failed documents retried). Returns { queued: true }.',
    inputSchema: KEYED,
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return storeSend('POST', '/v1/integrations/quickbooks/sync', rest, idempotencyKey);
    },
  },
  {
    name: 'list_quickbooks_docs',
    description:
      'Sync history: the QuickBooks documents Crossly posted or will post, newest first (kind, marketplace, date, total, sale count, status, error, QuickBooks link). Page with meta.nextCursor.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: [...DOC_STATUSES],
          description:
            'pending = waiting to be posted (or changed since the last post); posted = in QuickBooks; failed = the last post failed (error says why), retried up to 10 times, then it waits for repost_quickbooks_doc; deleted_in_qbo = deleted or voided in QuickBooks. Omit for all.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Documents per page (1-100). Default 25.' },
        cursor: { type: 'string', description: 'meta.nextCursor from the previous page.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/integrations/quickbooks/docs', args),
  },
  {
    name: 'repost_quickbooks_doc',
    description:
      'Post a failed document, or one deleted or voided in QuickBooks, again (it goes out with the next sync, which is queued).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The document id from list_quickbooks_docs.' },
        ...IDEMPOTENCY_PROP,
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      const { id, ...body } = rest as { id: string } & Record<string, unknown>;
      return storeSend(
        'POST',
        `/v1/integrations/quickbooks/docs/${encodeURIComponent(id)}/repost`,
        body,
        idempotencyKey,
      );
    },
  },
  {
    name: 'disconnect_quickbooks',
    description:
      'Destructive: disconnect QuickBooks for this store. Crossly revokes and forgets its tokens at Intuit and stops posting. Documents already posted stay in QuickBooks.',
    inputSchema: STORE_ONLY,
    handler: (args) => storeSend('DELETE', '/v1/integrations/quickbooks', args),
  },
];
