import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Sync Crossly to Notion (Settings › Integrations › Notion), backed by /v1/integrations/notion. Crossly keeps
 * databases in the seller's Notion workspace up to date under one shared page: Crossly Sales and Crossly Inventory,
 * plus Crossly Listings when turned on. One connection per store: every tool takes an optional storefrontId
 * (X-Storefront-Id); omitted = the default store. Connecting is a browser step: get_notion_connect_url returns the
 * consent page (with Notion's page picker) to open.
 */
const STORE_ONLY = { type: 'object' as const, properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false };

const withKey = (args: unknown) => {
  const { idempotencyKey, ...rest } = (args ?? {}) as Record<string, unknown> & { idempotencyKey?: string };
  return { idempotencyKey, rest };
};

export const notionTools: ToolDef[] = [
  {
    name: 'get_notion_sync',
    description:
      "The store's Notion sync: whether it is configured, the connection status (not_connected, choose_page, active, revoked), the workspace, the parent page, the Crossly databases (id, url), whether Listings is on, last sync time and mode, rows per database, and the last error.",
    inputSchema: STORE_ONLY,
    handler: (args) => storeGet('/v1/integrations/notion', args),
  },
  {
    name: 'get_notion_connect_url',
    description:
      "The Notion consent URL to open in a browser to connect a Notion workspace for this store. In Notion's page picker, share the page the Crossly databases should go under. If exactly one page is shared, Crossly sets up there by itself; otherwise call list_notion_pages then set_notion_page.",
    inputSchema: STORE_ONLY,
    handler: (args) => storeSend('POST', '/v1/integrations/notion/connect-url', args),
  },
  {
    name: 'list_notion_pages',
    description: 'The Notion pages shared with Crossly (id, title, url, icon), to pick the one the Crossly databases go under.',
    inputSchema: STORE_ONLY,
    handler: (args) => storeGet('/v1/integrations/notion/pages', args),
  },
  {
    name: 'set_notion_page',
    description:
      'Sync under this Notion page: makes the Crossly Sales and Inventory databases there (and Listings, when on) and queues the first full sync. Picking another page later makes new databases there; the old ones stay in Notion.',
    inputSchema: {
      type: 'object',
      properties: {
        pageId: { type: 'string', description: 'The Notion page id (32 hex digits, dashes optional) from list_notion_pages.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['pageId'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('PUT', '/v1/integrations/notion/page', args),
  },
  {
    name: 'update_notion_settings',
    description: 'Turn the optional Crossly Listings database on (made at the next sync, which is queued now) or off (Crossly stops writing it; the database stays in Notion).',
    inputSchema: {
      type: 'object',
      properties: { listings: { type: 'boolean', description: 'true = keep a Crossly Listings database too.' }, ...STOREFRONT_ID_PROP },
      required: ['listings'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('PATCH', '/v1/integrations/notion/settings', args),
  },
  {
    name: 'sync_notion_now',
    description:
      'Sync now: queue a full sync to Notion (every row compared, changed rows written, rows gone from Crossly moved to the Notion trash, deleted Crossly databases or columns made again). Returns { queued: true }.',
    inputSchema: { type: 'object', properties: { ...IDEMPOTENCY_PROP, ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return storeSend('POST', '/v1/integrations/notion/sync', rest, idempotencyKey);
    },
  },
  {
    name: 'disconnect_notion',
    description:
      'Disconnect Notion for this store: Crossly revokes and forgets its token and stops syncing. The Crossly databases and their rows stay in Notion.',
    inputSchema: STORE_ONLY,
    handler: (args) => storeSend('DELETE', '/v1/integrations/notion', args),
  },
];
