/**
 * The store's Sentry integration over MCP (Settings › Integrations › Sentry): status, linked Sentry issues, the Alert
 * Action log, unlink and disconnect. Same /v1 routes as the SDK's `sentry` resource. Installing happens in Sentry and
 * on the signed-in setup page, so there is no install tool. A token is never returned.
 */
import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import type { ToolDef } from './types.js';

type Args = Record<string, unknown> & {
  view?: string;
  id?: string;
  recordType?: string;
  recordId?: string;
  limit?: number;
};

export const sentryTools: ToolDef[] = [
  {
    name: 'sentry_integration',
    description:
      "The store's Sentry integration. view=status (default): configured, the install link, the linked Sentry org and " +
      'its status. view=links: Sentry issues linked to listings, orders and workflow runs (recordType + recordId for ' +
      "one record's links). view=alert_actions: the Alert Action log (notify the store / pause automations, one row " +
      'per alert event). view=unlink: remove one issue link (id). view=disconnect: delete the installation tokens ' +
      '(uninstall the app in Sentry separately).',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['status', 'links', 'alert_actions', 'unlink', 'disconnect'],
          default: 'status',
          description:
            'status (default): the installation. links: Sentry issues linked to records. alert_actions: the Alert ' +
            'Action log. unlink: remove one issue link (id). disconnect: delete the installation tokens.',
        },
        recordType: {
          type: 'string',
          enum: ['listing', 'order', 'workflow_run'],
          description: 'view=links: the record kind.',
        },
        recordId: { type: 'string', description: 'view=links: the record id (with recordType).' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'view=links: at most this many (default 50).',
        },
        id: { type: 'string', description: 'view=unlink: the issue link id (from view=links).' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { view = 'status', id, recordType, recordId, limit, ...store } = args as Args;
      switch (view) {
        case 'links':
          return storeGet('/v1/integrations/sentry/links', {
            ...store,
            ...(recordType ? { recordType } : {}),
            ...(recordId ? { recordId } : {}),
            ...(limit ? { limit } : {}),
          });
        case 'alert_actions':
          return storeGet('/v1/integrations/sentry/actions', store);
        case 'unlink':
          if (!id) throw new Error('view=unlink needs id (from view=links)');
          return storeSend('DELETE', `/v1/integrations/sentry/links/${encodeURIComponent(id)}`, store);
        case 'disconnect':
          return storeSend('DELETE', '/v1/integrations/sentry', store);
        default:
          return storeGet('/v1/integrations/sentry', store);
      }
    },
  },
];
