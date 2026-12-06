import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Creator Studio access (docs/creator/02 §2, 09 §3.2): what you may author on
 * your plan, the experience API keys your back-ends and CI use, and the
 * owner's reads over a Classic game package (store receipts; play stats are worlds_classic_stats in tools/worlds.ts).
 *
 * Authoring needs a Starter plan or higher. A refusal comes back as a 402
 * `plan_required` / `creator_limit_reached` naming the plan that unlocks it —
 * call get_creator_entitlements first to know before you try.
 */
const KEY_ID = { type: 'string', format: 'uuid', description: 'The experience key.' } as const;
const PKG_ID = { type: 'string', format: 'uuid', description: 'The game package (experience).' } as const;
const CURSOR = { type: 'string', description: 'pagination.nextCursor from the previous page.' } as const;
const LIMIT = { type: 'integer', minimum: 1, maximum: 100, description: 'Page size (default 25).' } as const;

export const creatorPlatformTools: ToolDef[] = [
  {
    name: 'get_creator_entitlements',
    operation: 'getCreatorEntitlement',
    description:
      'What you can do in Creator Studio and Carnival Studio: your plan, whether you can author (Starter+), whether your existing creations are grandfathered, and every limit (live items, experiences, card games, collaborators, test-server minutes) with used and remaining.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/entitlements', {}),
  },
  {
    name: 'list_experience_keys',
    operation: 'listCreatorExperienceKeys',
    description: "Your experience API keys (never the secret), newest first. Cursor-paged. experienceId = the keys that reach one game (a game's own keys are narrowed to it alone).",
    inputSchema: {
      type: 'object',
      properties: {
        cursor: CURSOR,
        limit: LIMIT,
        includeRevoked: { type: 'boolean', description: 'Include revoked keys.' },
        experienceId: { type: 'string', format: 'uuid', description: 'Only the keys that reach this game.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { cursor, limit, includeRevoked, experienceId } = args as { cursor?: string; limit?: number; includeRevoked?: boolean; experienceId?: string };
      return apiGet('/v1/creator/experience-keys', {
        ...(cursor ? { cursor } : {}),
        ...(limit ? { limit } : {}),
        ...(includeRevoked ? { includeRevoked: 'true' } : {}),
        ...(experienceId ? { experienceId } : {}),
      });
    },
  },
  {
    name: 'issue_experience_key',
    operation: 'createCreatorExperienceKey',
    description:
      'Issue an experience API key for a back-end or CI job. Scopes: worlds:read|write|publish|data|analytics|monetize, items:write, or a game key\'s narrow ones (worlds:stats:read, worlds:versions:publish, worlds:badges:write, worlds:messaging:publish; set experienceIds to that one game) — only ones your token holds. ipAllowlist is required (CIDRs; use ["0.0.0.0/0","::/0"] for anywhere). The token is returned ONCE: hand it to the user to store as a secret, never echo it elsewhere.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 80, description: 'A name for the key, so you know what uses it (CI, game server).' },
        scopes: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'What the key may do (worlds:* scopes only, e.g. worlds:data, worlds:analytics).' },
        ipAllowlist: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50, description: 'IPs or CIDR ranges the key is accepted from (1-50); requests from elsewhere are refused.' },
        experienceIds: { type: 'array', items: { type: 'string', format: 'uuid' }, description: 'Limit the key to these experiences (omit for all of yours).' },
        environment: { type: 'string', enum: ['live', 'test'], description: 'live: accepted by production only; test: accepted by the sandbox only.' },
        expiresInDays: { type: 'integer', minimum: 1, maximum: 730, description: 'Days until the key stops working (1-730).' },
      },
      required: ['name', 'scopes', 'ipAllowlist'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/creator/experience-keys', args),
  },
  {
    name: 'rotate_experience_key',
    operation: 'createCreatorExperienceKeyRotate',
    description: 'Replace an experience key with a new one (same settings; new token returned ONCE). The old key keeps working for overlapHours (default 24, 0 = revoke now, max 168).',
    inputSchema: {
      type: 'object',
      properties: { id: KEY_ID, overlapHours: { type: 'number', minimum: 0, maximum: 168, description: 'Hours the old secret keeps working beside the new one (0-168), so deploys can switch over.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, overlapHours } = args as { id: string; overlapHours?: number };
      return apiPost(`/v1/creator/experience-keys/${encodeURIComponent(id)}/rotate`, overlapHours === undefined ? {} : { overlapHours });
    },
  },
  {
    name: 'revoke_experience_key',
    operation: 'deleteCreatorExperienceKey',
    description: 'Revoke an experience key now. Always allowed, whatever your plan.',
    inputSchema: { type: 'object', properties: { id: KEY_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiDelete(`/v1/creator/experience-keys/${encodeURIComponent(id)}`);
    },
  },
  {
    name: 'list_world_game_package_receipts',
    operation: 'listWorldGamePackageReceipts',
    description: 'Store sales of one of your game packages, newest first: item, price paid, edition, when — never who bought. Cursor-paged.',
    inputSchema: {
      type: 'object',
      properties: { id: PKG_ID, cursor: CURSOR, limit: LIMIT },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, cursor, limit } = args as { id: string; cursor?: string; limit?: number };
      return apiGet(`/v1/world/games/packages/${encodeURIComponent(id)}/receipts`, {
        ...(cursor ? { cursor } : {}),
        ...(limit ? { limit } : {}),
      });
    },
  },
];
