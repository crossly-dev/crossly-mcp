/**
 * The store's Asana integration over MCP (Settings › Integrations › Asana): status, the workspace / project /
 * section pickers, the settings, the tasks linked to the store, a test task, and disconnect. Same /v1 routes as the
 * SDK's `asana` resource. Connecting an account needs a person on Asana's consent screen, so there is no connect view (status
 * returns `settingsUrl`). A token is never returned.
 */
import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import type { ToolDef } from './types.js';

const RECORD_TYPES = ['order', 'inventory_item'];
const EVENT_KEYS = ['new_order', 'order_cancelled', 'return_requested', 'sold_out', 'low_stock'];
const SETTING_KEYS = [
  'workspaceId',
  'projectId',
  'sectionId',
  'events',
  'completeMarksShipped',
  'tasksCreateDrafts',
] as const;

type Args = Record<string, unknown> & {
  view?: string;
  workspaceId?: string | null;
  projectId?: string | null;
  recordType?: string;
  recordId?: string;
  state?: string;
  limit?: number;
  storefrontId?: string;
};

export const asanaTools: ToolDef[] = [
  {
    name: 'asana_integration',
    description:
      "The store's Asana integration. view=status (default): configured, the connected account, workspace, project, " +
      'section, event toggles, the two opt-in switches and open task count (settingsUrl is its settings page). ' +
      "view=workspaces: the account's workspaces. view=projects: a workspace's projects (workspaceId). " +
      "view=sections: a project's sections (projectId). view=tasks: Asana tasks linked to the store (filter " +
      'recordType + recordId, state, limit). view=update: save workspaceId, projectId, sectionId, events, ' +
      'completeMarksShipped, tasksCreateDrafts. view=test_task: create one sample task in the chosen project to ' +
      'check the connection (at most one a minute; it changes nothing in Crossly). view=disconnect: remove the ' +
      'webhook, revoke access and disconnect.',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['status', 'workspaces', 'projects', 'sections', 'tasks', 'update', 'test_task', 'disconnect'],
          default: 'status',
          description:
            'status (default): the connection and its settings. workspaces / projects / sections: the pickers. ' +
            'tasks: the tasks linked to the store. update: save the settings passed. test_task: create one sample ' +
            'task and return its link. disconnect: revoke access and disconnect.',
        },
        workspaceId: {
          type: ['string', 'null'],
          description:
            'view=projects: the workspace to list. view=update: the workspace to use (from view=workspaces).',
        },
        projectId: {
          type: ['string', 'null'],
          description:
            'view=sections: the project to list. view=update: the project tasks go to (from view=projects); null ' +
            'stops automatic tasks.',
        },
        sectionId: {
          type: ['string', 'null'],
          description: 'view=update: the section new tasks land in (from view=sections), or null for none.',
        },
        events: {
          type: 'object',
          properties: Object.fromEntries(EVENT_KEYS.map((k) => [k, { type: 'boolean' }])),
          additionalProperties: false,
          description:
            'view=update: which store events create a task, each true or false: new_order, order_cancelled, ' +
            'return_requested, sold_out, low_stock. Keys left out keep their setting.',
        },
        completeMarksShipped: {
          type: 'boolean',
          description:
            'view=update: when true, completing an order task in Asana marks that order shipped in Crossly and ' +
            'tells the marketplace. Off unless turned on.',
        },
        tasksCreateDrafts: {
          type: 'boolean',
          description:
            'view=update: when true, a task added to the project in Asana becomes an unlisted inventory item in ' +
            'Crossly. Off unless turned on.',
        },
        recordType: {
          type: 'string',
          enum: RECORD_TYPES,
          description: 'view=tasks: only tasks about an order, or about an inventory_item.',
        },
        recordId: { type: 'string', description: 'view=tasks: the record id (with recordType).' },
        state: { type: 'string', enum: ['open', 'resolved'], description: 'view=tasks: only open or resolved.' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'view=tasks: at most this many (default 50).',
        },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as Args;
      const store = a.storefrontId ? { storefrontId: a.storefrontId } : {};
      switch (a.view ?? 'status') {
        case 'workspaces':
          return storeGet('/v1/integrations/asana/workspaces', store);
        case 'projects':
          if (!a.workspaceId) throw new Error('view=projects needs workspaceId (from view=workspaces)');
          return storeGet(`/v1/integrations/asana/workspaces/${encodeURIComponent(a.workspaceId)}/projects`, store);
        case 'sections':
          if (!a.projectId) throw new Error('view=sections needs projectId (from view=projects)');
          return storeGet(`/v1/integrations/asana/projects/${encodeURIComponent(a.projectId)}/sections`, store);
        case 'tasks':
          return storeGet('/v1/integrations/asana/tasks', {
            ...store,
            ...(a.recordType ? { recordType: a.recordType } : {}),
            ...(a.recordId ? { recordId: a.recordId } : {}),
            ...(a.state ? { state: a.state } : {}),
            ...(a.limit ? { limit: a.limit } : {}),
          });
        case 'update': {
          const settings = Object.fromEntries(SETTING_KEYS.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
          return storeSend('PATCH', '/v1/integrations/asana', { ...store, ...settings });
        }
        case 'test_task':
          return storeSend('POST', '/v1/integrations/asana/test-task', store);
        case 'disconnect':
          return storeSend('DELETE', '/v1/integrations/asana', store);
        default:
          return storeGet('/v1/integrations/asana', store);
      }
    },
  },
];
