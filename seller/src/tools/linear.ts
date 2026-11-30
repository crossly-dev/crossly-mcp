/**
 * The store's Linear integration over MCP (Settings › Integrations › Linear): status, the team / project / label
 * pickers, settings, the issues Crossly filed, and creating an issue from a record. Same /v1 routes as the SDK's
 * `linear` resource. Connecting a workspace needs a person on Linear's consent screen, so there is no connect tool
 * (status returns `settingsUrl`). A token is never returned.
 */
import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import type { ToolDef } from './types.js';

const RECORD_TYPES = ['listing', 'order', 'inventory_item', 'workflow', 'connection'];
const EVENT_KEYS = ['publish_failed', 'connection_lost', 'return_requested', 'automation_failed', 'low_stock'];

type Args = Record<string, unknown> & {
  view?: string;
  teamId?: string;
  recordType?: string;
  recordId?: string;
  state?: string;
  limit?: number;
};

export const linearTools: ToolDef[] = [
  {
    name: 'linear_integration',
    description:
      "The store's Linear integration. view=status (default): configured, the connected workspace, team, project, " +
      'labels, event toggles and open issue count (settingsUrl to connect). view=teams: the workspace teams. ' +
      'view=projects / view=labels: a team\'s projects or labels (teamId). view=issues: Linear issues Crossly filed ' +
      '(filter recordType + recordId, state, limit). view=disconnect: revoke the token and disconnect.',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['status', 'teams', 'projects', 'labels', 'issues', 'disconnect'],
          default: 'status',
          description:
            'status (default): the connection and its settings. teams: the workspace teams. projects / labels: a ' +
            "team's projects or labels (teamId). issues: the issues Crossly filed. disconnect: revoke and disconnect.",
        },
        teamId: { type: 'string', description: 'view=projects / view=labels: the Linear team id.' },
        recordType: { type: 'string', enum: RECORD_TYPES, description: 'view=issues: the record kind.' },
        recordId: { type: 'string', description: 'view=issues: the record id (with recordType).' },
        state: { type: 'string', enum: ['open', 'resolved'], description: 'view=issues: only open or resolved.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'view=issues: at most this many (default 50).' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { view = 'status', teamId, recordType, recordId, state, limit, ...store } = args as Args;
      switch (view) {
        case 'teams':
          return storeGet('/v1/integrations/linear/teams', store);
        case 'projects':
          if (!teamId) throw new Error('view=projects needs teamId (from view=teams)');
          return storeGet(`/v1/integrations/linear/teams/${encodeURIComponent(teamId)}/projects`, store);
        case 'labels':
          if (!teamId) throw new Error('view=labels needs teamId (from view=teams)');
          return storeGet(`/v1/integrations/linear/teams/${encodeURIComponent(teamId)}/labels`, store);
        case 'issues':
          return storeGet('/v1/integrations/linear/issues', {
            ...store,
            ...(recordType ? { recordType } : {}),
            ...(recordId ? { recordId } : {}),
            ...(state ? { state } : {}),
            ...(limit ? { limit } : {}),
          });
        case 'disconnect':
          return storeSend('DELETE', '/v1/integrations/linear', store);
        default:
          return storeGet('/v1/integrations/linear', store);
      }
    },
  },
  {
    name: 'linear_update_settings',
    description:
      'Set where and when Crossly files Linear issues for the store: teamId (null stops automatic issues), projectId, ' +
      'labelIds, and events (publish_failed, connection_lost, return_requested, automation_failed, low_stock: true/false).',
    inputSchema: {
      type: 'object',
      properties: {
        teamId: { type: ['string', 'null'], description: 'A team id from linear_integration view=teams.' },
        projectId: { type: ['string', 'null'], description: "A project id of that team, or null for none." },
        labelIds: { type: 'array', items: { type: 'string' }, maxItems: 10, description: 'Label ids to add to every issue.' },
        events: {
          type: 'object',
          properties: Object.fromEntries(EVENT_KEYS.map((k) => [k, { type: 'boolean' }])),
          additionalProperties: false,
          description:
            'Which events file an issue automatically, each true or false: publish_failed, connection_lost, ' +
            'return_requested, automation_failed, low_stock. Keys left out keep their setting.',
        },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('PATCH', '/v1/integrations/linear', args),
  },
  {
    name: 'linear_create_issue',
    description:
      'Create a Linear issue from a Crossly record (a listing, order, inventory item, workflow or marketplace ' +
      "connection) in the store's Linear team. The description carries the record's details and a link back to " +
      'Crossly. Returns the issue identifier (e.g. OPS-123) and url.',
    inputSchema: {
      type: 'object',
      properties: {
        recordType: {
          type: 'string',
          enum: RECORD_TYPES,
          description: 'The record kind: listing, order, inventory_item, workflow, or connection (a marketplace account).',
        },
        recordId: { type: 'string', description: 'The record id (a marketplace id such as ebay for connection).' },
        title: { type: 'string', maxLength: 250, description: 'Default: the record kind and its title.' },
        description: { type: 'string', maxLength: 10000, description: 'Markdown notes placed above the record facts.' },
        priority: { type: 'integer', enum: [0, 1, 2, 3, 4], description: '0 none, 1 urgent, 2 high, 3 medium, 4 low.' },
        teamId: { type: 'string', description: "Another team of the workspace; default the connection's team." },
        ...STOREFRONT_ID_PROP,
      },
      required: ['recordType', 'recordId'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/integrations/linear/issues', args),
  },
];
