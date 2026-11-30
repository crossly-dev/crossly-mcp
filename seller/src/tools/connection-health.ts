/**
 * The connection health center (/v1/connections/health, SDK `connectionHealth`): every marketplace account with its
 * expiry forecast and what depends on it.
 *
 * No `operation` yet: the v1 route is new and the generated operation table (src/generated, from the API's OpenAPI
 * emit) picks it up on the next `generate` run; then the tool names its operationId.
 */
import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

export const connectionHealthTools: ToolDef[] = [
  {
    name: 'get_connections_health',
    description:
      'Every marketplace account with how it is signed in (oauth / browser_session), when Crossly last saw it work, and its ' +
      'expiry forecast (forecast.daysLeft; forecast.expiringSoon = live and ending within 3 days; source "token" is a hard ' +
      'expiry, "typical" the marketplace\'s usual lifetime: eBay 18 months from connecting, Etsy 90 days from last use, ' +
      'Mercari about a month from sign-in). Each account also lists what needs it: workflows (automations acting on it; ' +
      'pausedReason "connection_expired" = Crossly paused it because the account died, it resumes after a reconnect), ' +
      'detected-event rules written for it, and listingsAtRisk (live listings here whose item is live elsewhere too). ' +
      'meta.expiringSoon counts the accounts to reconnect soon.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/connections/health'),
  },
];
