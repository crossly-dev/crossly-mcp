import { apiGet, apiPut } from '../api.js';
import type { ToolDef } from './types.js';

/**
 * Your stores' OAuth apps (spec DV1): an app is owned by a STORE, and what it earns (app-share fees) pays out to
 * that store's payout account. Reads plus choosing the owning store.
 *
 * Note what is NOT here: registering an app, editing its credentials / redirect URIs / scopes, rotating a secret
 * or deleting one. Minting a credential that other people's software authenticates with is a deliberate act at a
 * keyboard (Settings › API & developers, or the SDK's apps.register with your own token), not a button to hand an
 * agent. The same stance tools/apps.ts and tools/connected_apps.ts take.
 */
export const developerAppsTools: ToolDef[] = [
  {
    name: 'list_developer_apps',
    operation: 'listDeveloperApps',
    description:
      "List your stores' OAuth apps — software your stores built for other Crossly sellers — plus any of yours " +
      'still waiting for a store. Each has id, name, clientId, ownerStorefrontId + storeName (the store that owns it ' +
      'and is paid what it earns), status (live | in_review | listed | needs_store | revoked), installs (connected ' +
      'sellers), lifetimeEarningsCents (US CENTS) and monetization. `meta.stores` lists the stores you may register ' +
      'apps for. Needs apps:read; a teammate sees only the stores they hold apps:read on.',
    inputSchema: {
      type: 'object',
      properties: {
        storefrontId: { type: 'string', description: 'Only this store’s apps (a store id from meta.stores).' },
        q: { type: 'string', description: 'Search by app name or client id.' },
        status: {
          type: 'string',
          enum: ['live', 'in_review', 'listed', 'needs_store', 'revoked', 'all'],
          description: 'Default: every app that is not deleted.',
        },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Apps per page, 1-100.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/developer/apps', {
        storefrontId: args.storefrontId,
        q: args.q,
        status: args.status,
        page: args.page,
        pageSize: args.pageSize,
      }),
  },
  {
    name: 'get_developer_app',
    operation: 'getDeveloperApp',
    description:
      "One of your stores' OAuth apps by id (from list_developer_apps): the same fields, with its owning store. " +
      'Its secret is never returned.',
    inputSchema: {
      type: 'object',
      properties: { appId: { type: 'string', description: 'The app id (not its clientId).' } },
      required: ['appId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/developer/apps/${encodeURIComponent(args.appId as string)}`),
  },
  {
    name: 'set_developer_app_store',
    operation: 'updateDeveloperAppStore',
    description:
      'Choose (or change) the store that owns an OAuth app — for an app whose status is needs_store, this releases ' +
      'its held earnings to that store. The store must belong to the same business. The app keeps its client id, ' +
      'secret, connected sellers and webhooks; its unpaid earnings move with it. Confirm the store with the user ' +
      'first. Needs apps:write on that store.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: { type: 'string', description: 'The app id (from list_developer_apps).' },
        storefrontId: { type: 'string', description: 'The store id (from list_developer_apps meta.stores).' },
      },
      required: ['appId', 'storefrontId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut(`/v1/developer/apps/${encodeURIComponent(args.appId as string)}/store`, {
        storefrontId: args.storefrontId,
      }),
  },
];
