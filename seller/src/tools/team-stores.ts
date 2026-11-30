import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The team per store (spec SC5): who staffs which store, with which permissions. Mirrors /v1/team/members,
 * /v1/team/invites and /v1/team/members/:id/stores/:store. The owner sees and changes everything; a teammate only
 * the stores where they hold team access, and never above their own level there.
 */

const MEMBER_ID = {
  type: 'string',
  format: 'uuid',
  description: 'The team member row id (`id` from list_team_members), not their user id.',
} as const;

const STORE = {
  type: 'string',
  maxLength: 60,
  description:
    "A store id (from list_team_stores), or 'all' for the explicit \"All current and future stores\" entry, which only " +
    'the account owner can give. Access is never inherited: a store a member has no grant for (and no all-stores ' +
    'entry) is one they cannot act in.',
} as const;

const PERMISSIONS = {
  type: 'array',
  items: { type: 'string', maxLength: 60 },
  maxItems: 160,
  description:
    "Permission ids from the store permission catalog, e.g. 'listings.view', 'listings.create', 'listings.price', " +
    "'listings.delete', 'orders.ship', 'orders.labels', 'orders.refund', 'offers.counter', 'messages.send', " +
    "'crosspost.publish', 'connections.manage', 'analytics.money', 'finance.view', 'ads.manage', 'team.invite', " +
    "'billing.manage'. Presets the dashboard offers: Viewer, Lister, Shipper, Customer service, Manager, Admin. " +
    "With roleId, the role's permissions are always held and these ADD to them; without it, give at least one. " +
    'An unknown id fails the call with `unknown permission`.',
} as const;

const ROLE_ID = {
  type: ['string', 'null'],
  format: 'uuid',
  description:
    'A saved custom team role to follow (id from list_team_roles). Its later edits reach this store access; the ' +
    'permissions you pass are kept on top of it. null or omitted = custom access (the permissions alone).',
} as const;

const LIMITS = {
  type: 'object',
  properties: {
    refundCapCents: { type: ['integer', 'null'], minimum: 0, description: 'Largest single refund, in cents. null = no cap.' },
    discountCapPct: {
      type: ['integer', 'null'],
      minimum: 0,
      maximum: 100,
      description: 'Largest discount (counter-offers, promotions), in whole percent. null = no cap.',
    },
    adSpendCapCents: { type: ['integer', 'null'], minimum: 0, description: 'Largest ad campaign budget, in cents. null = no cap.' },
    marketplaces: {
      type: ['array', 'null'],
      items: { type: 'string' },
      description: "Marketplaces they may act on ('ebay', 'poshmark', …). null = every one the store connects.",
    },
  },
  additionalProperties: false,
  description: 'Caps and marketplace scope for this store. Omit for none.',
} as const;

export const teamStoreTools: ToolDef[] = [
  {
    name: 'list_team_members',
    operation: 'listTeamMembers',
    description:
      'List team members with the stores each staffs: { id, memberUserId, email, displayName, role, addedAt, ' +
      'lastActiveAt, stores: [{ key, storeName, permissions, limits, preset, summary }] }. Envelope { data, pagination }.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 200, description: 'Search names and emails.' },
        store: {
          type: 'string',
          description:
            "A store id (that store's members, each with only that store's access), 'all' (members holding the all-stores " +
            "entry) or 'any' (the whole business). Omitted: every store.",
        },
        role: { type: 'string', description: "A preset id (viewer, lister, shipper, customer_service, manager, admin), 'custom' or 'account_admin'." },
        permission: { type: 'string', description: 'Members holding this permission id in some store.' },
        status: {
          type: 'string',
          enum: ['active', 'no_stores'],
          description: 'active = staffs at least one store; no_stores = on the team but staffs no store.',
        },
        lastActive: {
          type: 'string',
          enum: ['7d', '30d', '90d', 'over_90d', 'never'],
          description: 'Active within the last 7 / 30 / 90 days, not for over 90 days, or never signed in.',
        },
        sort: {
          type: 'string',
          enum: ['name', 'added', 'last_active'],
          description: 'name (A-Z), added (newest first) or last_active (most recent first).',
        },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Members per page, 1-100.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/team/members', args as Record<string, unknown>),
  },
  {
    name: 'list_team_invites',
    operation: 'listTeamInvites',
    description: 'List team invitations with the stores each adds the person to. status defaults to pending.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 200, description: 'Search invitee emails.' },
        store: {
          type: 'string',
          description:
            "A store id (the invitations reaching it: its own, all-stores and account-wide ones), 'all', or 'any' (the " +
            'whole business). Omitted: every store.',
        },
        status: {
          type: 'string',
          enum: ['pending', 'expired', 'accepted', 'revoked', 'all'],
          description: 'pending = waiting to be accepted (default); expired, accepted or revoked; all = every invitation.',
        },
        sort: {
          type: 'string',
          enum: ['newest', 'oldest', 'email', 'expires'],
          description: 'newest first (default), oldest first, by email A-Z, or soonest to expire first.',
        },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Invitations per page, 1-100.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/team/invites', args as Record<string, unknown>),
  },
  {
    name: 'list_team_stores',
    operation: 'listTeamStores',
    description: 'The stores whose team you may see, invite to (canInvite) and manage (canManage).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/team/stores'),
  },
  {
    name: 'get_team_member',
    operation: 'getTeamMember',
    description: 'One team member: added date, last active, the stores they staff, and the stores they can be added to.',
    inputSchema: { type: 'object', properties: { memberId: MEMBER_ID }, required: ['memberId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/team/members/${encodeURIComponent(String(args.memberId))}`),
  },
  {
    name: 'get_team_store_access',
    operation: 'getTeamMemberStore',
    description: "A member's permissions and limits in one store, and whether you can change them.",
    inputSchema: {
      type: 'object',
      properties: { memberId: MEMBER_ID, store: STORE },
      required: ['memberId', 'store'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/team/members/${encodeURIComponent(String(args.memberId))}/stores/${encodeURIComponent(String(args.store))}`),
  },
  {
    name: 'invite_team_member_to_stores',
    operation: 'createTeamInvite',
    description:
      'Invite someone to one or more stores, each with its own permissions and limits. Returns a ONE-TIME acceptUrl to ' +
      'share; nothing is emailed. The stores apply when they accept. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        inviteeEmail: { type: 'string', format: 'email', maxLength: 255, description: "The person's email address." },
        stores: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description: 'The stores to add them to, 1-100, each { store, permissions, limits? }.',
          items: {
            type: 'object',
            properties: { store: STORE, permissions: PERMISSIONS, limits: LIMITS, roleId: ROLE_ID },
            required: ['store', 'permissions'],
            additionalProperties: false,
          },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['inviteeEmail', 'stores'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/team/invites', body, idempotencyKey);
    },
  },
  {
    name: 'add_team_member_to_store',
    operation: 'createTeamMemberStore',
    description: 'Add an existing team member to a store with its permissions. 409 when they are already in it.',
    inputSchema: {
      type: 'object',
      properties: { memberId: MEMBER_ID, store: STORE, permissions: PERMISSIONS, limits: LIMITS, roleId: ROLE_ID, ...IDEMPOTENCY_PROP },
      required: ['memberId', 'store', 'permissions'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, memberId, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`/v1/team/members/${encodeURIComponent(String(memberId))}/stores`, body, idempotencyKey);
    },
  },
  {
    name: 'set_team_member_store_access',
    operation: 'updateTeamMemberStore',
    description: "Replace a member's permissions and limits in one store. You can't change your own access.",
    inputSchema: {
      type: 'object',
      properties: { memberId: MEMBER_ID, store: STORE, permissions: PERMISSIONS, limits: LIMITS, roleId: ROLE_ID, ...IDEMPOTENCY_PROP },
      required: ['memberId', 'store', 'permissions'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, memberId, store, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut(`/v1/team/members/${encodeURIComponent(String(memberId))}/stores/${encodeURIComponent(String(store))}`, body, idempotencyKey);
    },
  },
  {
    name: 'remove_team_member_from_store',
    operation: 'deleteTeamMemberStore',
    description: 'Remove a member from one store; their other stores and their team seat stay (revoke_team removes the seat).',
    inputSchema: {
      type: 'object',
      properties: { memberId: MEMBER_ID, store: STORE, ...IDEMPOTENCY_PROP },
      required: ['memberId', 'store'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, memberId, store } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiDelete(`/v1/team/members/${encodeURIComponent(String(memberId))}/stores/${encodeURIComponent(String(store))}`, idempotencyKey);
    },
  },
];
