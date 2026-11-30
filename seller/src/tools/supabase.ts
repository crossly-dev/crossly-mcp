import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Sync Crossly to Supabase (Settings › Integrations › Supabase), backed by /v1/integrations/supabase. Crossly keeps a
 * `crossly` schema in one of the seller's Supabase projects up to date: inventory_items, listings, platform_listings,
 * orders and sales. The connection belongs to the account (every store's data), so these tools take no storefrontId.
 * Connecting is a browser step: get_supabase_connect_url returns the consent page to open.
 */
const NO_ARGS = { type: 'object' as const, properties: {}, additionalProperties: false };

export const supabaseTools: ToolDef[] = [
  {
    name: 'get_supabase_sync',
    description:
      'Supabase sync status: whether it is configured, the connection status (not_connected, choose_project, active, revoked), the project, the crossly schema version, last sync time and mode, rows per table, and the last error.',
    inputSchema: NO_ARGS,
    handler: () => apiGet('/v1/integrations/supabase'),
  },
  {
    name: 'get_supabase_connect_url',
    description:
      'The Supabase consent URL to open in a browser to connect a Supabase account. After consent the seller lands on Settings › Integrations › Supabase to pick a project (or call list_supabase_projects then set_supabase_project).',
    inputSchema: NO_ARGS,
    handler: () => apiPost('/v1/integrations/supabase/connect-url', {}),
  },
  {
    name: 'list_supabase_projects',
    description: "The connected Supabase account's projects (ref, name, region, organization, status). Only an active project can be synced.",
    inputSchema: NO_ARGS,
    handler: () => apiGet('/v1/integrations/supabase/projects'),
  },
  {
    name: 'set_supabase_project',
    description:
      'Sync into this Supabase project: creates the crossly schema there (RLS on, service role only; no other schema is touched) and queues the first full sync. Switching projects leaves the old project\'s tables in place.',
    inputSchema: {
      type: 'object',
      properties: { ref: { type: 'string', description: 'The project ref (8-40 lowercase letters and digits) from list_supabase_projects.' } },
      required: ['ref'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/integrations/supabase/project', { ref: args.ref }),
  },
  {
    name: 'sync_supabase_now',
    description: 'Sync now: queue a full sync to the Supabase project (every row upserted, rows gone from Crossly removed). Returns { queued: true }.',
    inputSchema: { type: 'object', properties: { ...IDEMPOTENCY_PROP }, additionalProperties: false },
    handler: (args) => apiPost('/v1/integrations/supabase/sync', {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'disconnect_supabase',
    description:
      'Disconnect Supabase: Crossly forgets its tokens and stops syncing. The crossly tables and their rows stay in the Supabase project; drop the schema there to remove them.',
    inputSchema: NO_ARGS,
    handler: () => apiDelete('/v1/integrations/supabase'),
  },
];
