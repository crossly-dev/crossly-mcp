import { apiDelete, apiGet } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * "What third-party software can reach my store, and cut off anything I don't
 * recognise." A security audit an agent can actually run.
 *
 * Note what is NOT here: there is no tool to register an OAuth app or to mint
 * one a client secret. Creating a credential that other people's software will
 * authenticate with is a deliberate act by a developer at a keyboard, not
 * something to hand an agent a button for.
 */
export const connectedAppsTools: ToolDef[] = [
  {
    name: 'list_connected_apps',
    operation: 'listConnectedApps',
    description:
      'List third-party OAuth apps with access to this Crossly account. Each entry has grantId, appName, ' +
      'appDescription, developerName ("Built by": the developer or business name the app sets, else its store name, ' +
      'else its owner display name), developerEmail, scopes, connectedAt and lastUsedAt. `lastUsedAt` is the ' +
      'useful signal when auditing: an app that has never been used, or has been silent for months, is a ' +
      'candidate for disconnection. This is distinct from list_accounts, which is the marketplaces the seller ' +
      'sells on — these are programs acting on their behalf. publisherName is the same resolved name. ' +
      'Optional filters: q, scope, lastUsed; paging page/pageSize. meta.scopes lists every granted scope.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search text.' },
        scope: { type: 'string', description: 'Only apps granted this scope.' },
        lastUsed: {
          type: 'string',
          enum: ['7d', '30d', '90d', 'never', 'stale'],
          description: 'Used within 7/30/90 days, never used, or silent 90+ days.',
        },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Apps per page, 1-100.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/connected-apps', {
        q: args.q,
        scope: args.scope,
        lastUsed: args.lastUsed,
        page: args.page,
        pageSize: args.pageSize,
      }),
  },
  {
    name: 'disconnect_app',
    operation: 'deleteConnectedApp',
    description:
      'Disconnect a third-party app by GRANT id (from list_connected_apps — not the app id). Its access tokens ' +
      'stop working immediately and anything it was doing on a schedule stops. The seller can reconnect later by ' +
      "going through the app's own connect flow again. Confirm with the user first: this breaks a working " +
      'integration, and the breakage shows up wherever that app runs rather than in Crossly. Refused with ' +
      '403 not_available_to_apps when the caller is itself an OAuth app — one app may not disconnect another.',
    inputSchema: {
      type: 'object',
      properties: {
        grantId: { type: 'string', description: 'The `grantId` from list_connected_apps.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['grantId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(
        `/v1/connected-apps/${encodeURIComponent(args.grantId as string)}`,
        args.idempotencyKey as string | undefined,
      ),
  },
];
