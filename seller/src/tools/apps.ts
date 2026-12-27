import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The public developer-app directory, and a developer reading their own app's
 * revenue-share earnings. READ only.
 *
 * Note what is NOT here, exactly as in connected_apps: there is no tool to
 * register an OAuth app, change its credentials, scopes or redirect URIs, or
 * mint it a client secret. Creating a credential other people's software
 * authenticates with is a deliberate act by a developer at a keyboard in
 * Settings → API & developers → OAuth apps — not a button to hand an agent. The developer's own
 * public PROFILE and its listing toggle (still gated by Crossly review) are in
 * tools/app-profiles.ts.
 */
export const appsTools: ToolDef[] = [
  {
    name: 'list_apps',
    operation: 'listApps',
    description:
      'Browse the public Crossly app directory — third-party OAuth apps a developer built on the Crossly API and ' +
      'Crossly has listed. Each entry has clientId, name, tagline, category, logoUrl, screenshots, verified, ' +
      'developerName ("Built by": the developer or business name the app sets, else its store name, else its ' +
      'owner display name; null when none), scopes (what the app asks a seller to grant at install), monetization (`free` or ' +
      '`revenue_share`), revShareBps, and the homepage/support/privacy/terms URLs. Walk pages with the cursor ' +
      "returned in the response's `meta.nextCursor`. This is the catalog a seller installs from — distinct from " +
      'list_connected_apps, which is the apps already connected to THIS account.',
    inputSchema: {
      type: 'object',
      properties: {
        directory: {
          type: 'string',
          enum: ['seller', 'buyer', 'all'],
          description: 'seller (/seller-apps), buyer (/buyer-apps) or all (default).',
        },
        sort: {
          type: 'string',
          enum: ['popular', 'newest', 'verified'],
          description: 'popular = most installs (default), newest, or verified first.',
        },
        featured: { type: 'boolean', description: 'Only apps Crossly features.' },
        category: { type: 'string', description: 'Narrow to one directory category.' },
        q: { type: 'string', description: 'Free-text search over app name, tagline and developer name.' },
        limit: { type: 'integer', minimum: 1, maximum: 60, description: 'Page size (1-60).' },
        cursor: { type: 'string', description: "Opaque cursor from the previous page's `meta.nextCursor`." },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/apps', {
        directory: args.directory,
        sort: args.sort,
        featured: args.featured === undefined ? undefined : String(args.featured),
        category: args.category,
        q: args.q,
        limit: args.limit,
        cursor: args.cursor,
      }),
  },
  {
    name: 'get_app',
    operation: 'getApp',
    description:
      'One listed app from the public directory by its OAuth clientId or profile slug (from list_apps). Returns the same PublicApp ' +
      'shape: name, tagline, category, logoUrl, screenshots, verified, developerName (the "Built by" name), scopes, monetization, ' +
      'revShareBps and the homepage/support/privacy/terms URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        clientId: { type: 'string', description: "The app's OAuth `clientId`, from list_apps." },
      },
      required: ['clientId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/apps/${encodeURIComponent(args.clientId as string)}`),
  },
  {
    name: 'app_earnings',
    operation: 'getAppEarning',
    description:
      "Your app's revenue-share earnings ledger. Returns `summary` with availableCents (matured, payable now), " +
      'pendingCents (accrued, still in the hold window), paidCents (already paid out) and lifetimeCents (gross ' +
      'ever accrued) — all US CENTS — plus a `ledger` of entries (id, kind, amountCents in CENTS, basisCents in ' +
      'CENTS, bps, status, saleId, createdAt). Needs the `apps:read` scope and a token that owns the app. `appId` ' +
      'is the app id from Settings → API & developers → OAuth apps, not a clientId.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description: 'The app id (from Settings → API & developers → OAuth apps), not its clientId.',
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/apps/${encodeURIComponent(args.appId as string)}/earnings`),
  },
  {
    name: 'app_listing_allowance',
    operation: 'getAppListingAllowance',
    description:
      "Your app's listing allowance, read-only (only Crossly staff change it): whether sellers may list above their plan " +
      'through your app, limitMode (separate = its own per-seller limit; shared = counts toward the seller plan), limitPeriod (total managed listings or monthly), the per-seller listing limit and the platforms it is scoped to (e.g. 10,000 on Crossly Shop). ' +
      'Needs the apps:read scope and a token that owns the app.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description: 'The app id (from Settings → API & developers → OAuth apps), not its clientId.',
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/apps/${encodeURIComponent(args.appId as string)}/listing-allowance`),
  },
];
