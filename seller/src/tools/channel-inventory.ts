import { apiGet, apiPut, apiDelete, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const OOS_ENUM = {
  type: 'string',
  enum: ['end', 'zero', 'delete'],
  description:
    'What to do on this channel when its quantity hits 0. "end" delists it (the default, and every platform can do it). ' +
    '"zero" keeps the listing up showing 0 (only eBay and Shopify — keeps the itemId / product and does not burn a listing slot). ' +
    '"delete" hard-deletes it (only Whatnot). A value the platform cannot carry out is REJECTED — read the channel\'s ' +
    'capabilities.outOfStockActions first.',
} as const;

const ACCOUNT_ID = {
  accountId: {
    type: 'string',
    description: 'The platform account id (from list_channel_accounts or list_connections).',
  },
} as const;

const SETTINGS_PROPS = {
  quantityCap: { type: ['integer', 'null'], minimum: 0, description: 'Show at most this many on the account. null removes the cap.' },
  quantityBuffer: { type: 'integer', minimum: 0, description: 'Units to hold back from this account (a safety reserve). 0 = none.' },
  syncQuantity: {
    type: 'boolean',
    description: 'false = Crossly never pushes a count to this account (the out-of-stock action still runs when stock is really gone).',
  },
  outOfStockAction: OOS_ENUM,
  excludedListingIds: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs never synced to this account.' },
  excludedCategories: {
    type: 'array',
    items: { type: 'string' },
    description: 'Category names (any level of the taxonomy) never synced to this account.',
  },
  excludedSetIds: {
    type: 'array',
    items: { type: 'string' },
    description: 'Saved product set UUIDs whose members are never synced to this account.',
  },
  autoRepublish: {
    type: 'boolean',
    description:
      'Republish automatically when stock returns (default true). false = raise a restock prompt for this account and ' +
      'wait. Platforms that bring the same listing back themselves (restock.reactivatesInPlace: Etsy, Shopify, Whatnot, ' +
      'eBay) ignore it. A listing the seller ended by hand is never republished automatically.',
  },
  stockPush: {
    type: ['string', 'null'],
    enum: ['always', 'ask', 'never', null],
    description:
      "What a manual stock edit on the item page does to this account's live listings: \"always\" pushes the new count " +
      'without asking, "ask" asks first, "never" leaves them as they are. null = follow the store default ' +
      '(get_channel_store_defaults). Sales, bulk edits and API writes are not affected.',
  },
} as const;

const STOCK_PUSH_ENUM = {
  type: 'string',
  enum: ['always', 'ask', 'never'],
  description:
    'What a manual stock edit does on every account without its own choice: "always" push, "ask" first (the ' +
    'default), "never" push.',
} as const;

/** The store-level defaults every account without its own choice follows. */
const storeDefaultsTools: ToolDef[] = [
  {
    name: 'get_channel_store_defaults',
    description:
      "Get the store's channel defaults: stockPush (always | ask | never), what a manual stock edit does on every " +
      'platform account that has no stockPush of its own. isDefault=true = never set (ask).',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/channel-accounts/defaults', args),
  },
  {
    name: 'set_channel_store_defaults',
    description:
      "Set the store's channel defaults: stockPush (always | ask | never) for every platform account without its own " +
      'choice. An account keeps its own stockPush (set_channel_account_settings) over this.',
    inputSchema: {
      type: 'object',
      properties: { stockPush: STOCK_PUSH_ENUM, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['stockPush'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Record<string, unknown> & { idempotencyKey?: string };
      return storeSend('PUT', '/v1/channel-accounts/defaults', rest, idempotencyKey);
    },
  },
];

/** Per store + platform account (spec CN7). The per-platform-slot tools after these are deprecated aliases. */
const accountTools: ToolDef[] = [
  {
    name: 'list_channel_accounts',
    operation: 'listChannelAccounts',
    description:
      'List every connected platform account of the store with its inventory and restock settings: quantity cap, ' +
      'buffer, quantity-sync on/off, out-of-stock action, exclusion lists, restock auto-republish, and what each ' +
      "platform can do. An account with nothing set reports isDefault=true: with inherited=true it takes the store's " +
      'existing choice (the most common settings of its other accounts on that platform; restock off when the old ' +
      'store-wide switch was off), otherwise the defaults (real stock, sync on, end on sell-out, republish automatically).',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/channel-accounts', args),
  },
  {
    name: 'get_channel_account_settings',
    operation: 'getChannelAccountSetting',
    description: "Get one platform account's inventory and restock settings in the store, plus the platform's capabilities.",
    inputSchema: {
      type: 'object',
      properties: { ...ACCOUNT_ID, ...STOREFRONT_ID_PROP },
      required: ['accountId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { accountId, ...rest } = args as Record<string, unknown> & { accountId: string };
      return storeGet(`/v1/channel-accounts/${encodeURIComponent(accountId)}/settings`, rest);
    },
  },
  {
    name: 'set_channel_account_settings',
    operation: 'updateChannelAccountSetting',
    description:
      "Set one platform account's inventory and restock settings in the store (merge write: omitted fields keep their " +
      'value). Hide real stock (quantityCap), hold units back (quantityBuffer), stop syncing (syncQuantity=false), ' +
      'choose the sell-out action, never sync some listings / categories / sets here, or choose whether a restocked ' +
      'item is republished here without asking (autoRepublish), or what a manual stock edit does here (stockPush). ' +
      'Exclusions never stop the sell-out action.',
    inputSchema: {
      type: 'object',
      properties: { ...ACCOUNT_ID, ...SETTINGS_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['accountId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { accountId, idempotencyKey, ...rest } = args as Record<string, unknown> & {
        accountId: string;
        idempotencyKey?: string;
      };
      return storeSend('PUT', `/v1/channel-accounts/${encodeURIComponent(accountId)}/settings`, rest, idempotencyKey);
    },
  },
  {
    name: 'reset_channel_account_settings',
    operation: 'deleteChannelAccountSetting',
    description:
      "Reset one platform account's settings in the store to the defaults (no cap, no buffer, sync on, end on " +
      'sell-out, no exclusions, republish automatically).',
    inputSchema: {
      type: 'object',
      properties: { ...ACCOUNT_ID, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['accountId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { accountId, idempotencyKey, ...rest } = args as Record<string, unknown> & {
        accountId: string;
        idempotencyKey?: string;
      };
      return storeSend('DELETE', `/v1/channel-accounts/${encodeURIComponent(accountId)}/settings`, rest, idempotencyKey);
    },
  },
];

const HISTORY_DAYS = {
  type: ['integer', 'null'],
  description:
    'How far back to import, in DAYS. null = all time (no limit); 0 = none (nothing imports automatically); a ' +
    'positive integer = that many days back, at most 3650.',
} as const;

/** The order-history import window, per platform account (not per store). */
const historyImportTools: ToolDef[] = [
  {
    name: 'get_account_history_import',
    operation: 'getChannelAccountHistoryImport',
    description:
      "Get one platform account's order-history import window: how far back its past sales, messages and active " +
      'listings import. days null = All time, 0 = None, N = the last N days; chosen=false means it was never chosen ' +
      '(nothing imports until it is set); backfillPending=true means setting it will run the one-time import now.',
    inputSchema: { type: 'object', properties: { ...ACCOUNT_ID }, required: ['accountId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/channel-accounts/${encodeURIComponent(args.accountId as string)}/history-import`),
  },
  {
    name: 'set_account_history_import',
    operation: 'updateChannelAccountHistoryImport',
    description:
      "Set one platform account's order-history import window (it also governs the automatic import of its active " +
      'listings). When the account has not had its one-time import yet, this runs it now with the chosen window. ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { ...ACCOUNT_ID, days: HISTORY_DAYS, ...IDEMPOTENCY_PROP },
      required: ['accountId', 'days'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut(
        `/v1/channel-accounts/${encodeURIComponent(args.accountId as string)}/history-import`,
        { days: args.days },
        args.idempotencyKey as string | undefined,
      ),
  },
];

export const channelInventoryTools: ToolDef[] = [
  ...accountTools,
  ...storeDefaultsTools,
  ...historyImportTools,
  {
    name: 'list_channel_inventory',
    operation: 'listChannelInventory',
    description:
      'Deprecated: use list_channel_accounts (removed next release). List every sales channel (one per connected platform account) with its per-channel inventory controls: quantity ' +
      'cap, buffer, quantity-sync on/off, out-of-stock action, exclusion lists, and what each platform is capable of. ' +
      'A channel with no controls set reports isDefault=true and behaves as it did before controls existed (real stock ' +
      'on every channel, sync on, end on sell-out).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/channel-inventory'),
  },
  {
    name: 'get_channel_inventory',
    operation: 'getChannelInventory',
    description: "Deprecated: use get_channel_account_settings (removed next release). Get one channel's inventory controls and the platform's capabilities (which out-of-stock actions it supports, whether it has a native quantity field).",
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Platform id, e.g. "ebay", "poshmark".' },
        accountSlot: { type: 'integer', minimum: 1, default: 1, description: 'Which of your accounts on this platform (1 unless you have more than one).' },
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const slot = (args.accountSlot as number) || 1;
      return apiGet(`/v1/channel-inventory/${encodeURIComponent(args.platform as string)}/${slot}`);
    },
  },
  {
    name: 'set_channel_inventory',
    operation: 'updateChannelInventory',
    description:
      'Deprecated: use set_channel_account_settings (removed next release). Set a channel\'s inventory controls (merge write — omitted fields keep their value). Use this to hide real stock ' +
      '(quantityCap), hold units back (quantityBuffer), stop syncing a channel (syncQuantity=false), choose what happens ' +
      'on sell-out (outOfStockAction), or never sync certain listings / categories / saved sets to this channel. ' +
      'Exclusions stop Crossly managing the count here but never stop the sell-out action.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Platform id, e.g. "ebay".' },
        accountSlot: { type: 'integer', minimum: 1, default: 1, description: 'Which of your accounts on this platform (1 unless you have more than one).' },
        quantityCap: { type: ['integer', 'null'], minimum: 0, description: 'Show at most this many on the channel. null removes the cap.' },
        quantityBuffer: { type: 'integer', minimum: 0, description: 'Units to hold back from this channel (a safety reserve). 0 = none.' },
        syncQuantity: { type: 'boolean', description: 'false = Crossly never pushes a count to this channel (the out-of-stock action still runs when stock is really gone).' },
        outOfStockAction: OOS_ENUM,
        excludedListingIds: { type: 'array', items: { type: 'string' }, description: 'Listing UUIDs never synced to this channel.' },
        excludedCategories: { type: 'array', items: { type: 'string' }, description: 'Category names (any level) never synced to this channel.' },
        excludedSetIds: { type: 'array', items: { type: 'string' }, description: 'Saved product set UUIDs whose members are never synced to this channel.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platform, accountSlot, idempotencyKey, ...body } = args as Record<string, unknown> & { platform: string; accountSlot?: number; idempotencyKey?: string };
      const slot = accountSlot || 1;
      return apiPut(`/v1/channel-inventory/${encodeURIComponent(platform)}/${slot}`, body, idempotencyKey);
    },
  },
  {
    name: 'reset_channel_inventory',
    operation: 'deleteChannelInventory',
    description: "Deprecated: use reset_channel_account_settings (removed next release). Reset a channel's inventory controls to the default (no cap, no buffer, sync on, end on sell-out, no exclusions).",
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Platform id.' },
        accountSlot: { type: 'integer', minimum: 1, default: 1, description: 'Which of your accounts on this platform.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const slot = (args.accountSlot as number) || 1;
      return apiDelete(`/v1/channel-inventory/${encodeURIComponent(args.platform as string)}/${slot}`, args.idempotencyKey as string | undefined);
    },
  },
];
