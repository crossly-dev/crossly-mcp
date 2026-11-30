import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Saved custom team roles (feature team-custom-roles): a business's own reusable permission sets, next to the
 * built-in presets. A store access can follow a role (`roleId` on add_team_member_to_store /
 * set_team_member_store_access / create_team_invite): editing the role then updates every store access following
 * it. Mirrors /v1/team/roles[/:id]. Anyone who may see some store's team reads roles; only the account owner
 * creates, changes or deletes them.
 *
 * `operation` is left off until the published OpenAPI carries /v1/team/roles (the next spec regen).
 */

const ROLE_ID = { type: 'string', format: 'uuid', description: 'The role id (`id` from list_team_roles).' } as const;

const NAME = {
  type: 'string',
  minLength: 1,
  maxLength: 60,
  description: "The role's name, unique in the business (any case) and not a built-in preset's (Viewer, Lister, …).",
} as const;

const DESCRIPTION = { type: ['string', 'null'], maxLength: 300, description: 'One line on who the role is for.' } as const;

const PERMISSIONS = {
  type: 'array',
  items: { type: 'string', maxLength: 60 },
  minItems: 1,
  maxItems: 160,
  description:
    "Permission ids from the store permission catalog, e.g. 'listings.view', 'listings.create', 'orders.ship', " +
    "'orders.labels', 'orders.refund', 'messages.send', 'crosspost.publish'. Caps and marketplaces are not part of a " +
    'role: they stay on each store access. An unknown id fails the call with `unknown permission`.',
} as const;

export const teamRoleTools: ToolDef[] = [
  {
    name: 'list_team_roles',
    description:
      'List the saved custom team roles: { id, name, description, permissions, followers, summary }. ' +
      'Envelope { data, pagination }.',
    inputSchema: {
      type: 'object',
      properties: {
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Roles per page, 1-100.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/team/roles', args as Record<string, unknown>),
  },
  {
    name: 'get_team_role',
    description: 'One saved team role with the store accesses following it (`following`: member, store, overrides).',
    inputSchema: { type: 'object', properties: { roleId: ROLE_ID }, required: ['roleId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/team/roles/${encodeURIComponent(String(args.roleId))}`),
  },
  {
    name: 'create_team_role',
    description: 'Save a custom team role (account owner only). 409 when the name is taken. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { name: NAME, description: DESCRIPTION, permissions: PERMISSIONS, ...IDEMPOTENCY_PROP },
      required: ['name', 'permissions'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/team/roles', body, idempotencyKey);
    },
  },
  {
    name: 'update_team_role',
    description:
      "Change a saved team role's name, description or permissions (account owner only). A permission change is " +
      'written into every store access following the role (each keeps its own extra permissions); the reply says how ' +
      'many (`propagated`) and any that could not be updated (`failed`).',
    inputSchema: {
      type: 'object',
      properties: { roleId: ROLE_ID, name: NAME, description: DESCRIPTION, permissions: PERMISSIONS, ...IDEMPOTENCY_PROP },
      required: ['roleId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, roleId, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPatch(`/v1/team/roles/${encodeURIComponent(String(roleId))}`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_team_role',
    description:
      'Delete a saved team role (account owner only). Store accesses following it keep exactly what they hold, as ' +
      'custom access; the reply says how many were detached.',
    inputSchema: {
      type: 'object',
      properties: { roleId: ROLE_ID, ...IDEMPOTENCY_PROP },
      required: ['roleId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, roleId } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiDelete(`/v1/team/roles/${encodeURIComponent(String(roleId))}`, idempotencyKey);
    },
  },
];
