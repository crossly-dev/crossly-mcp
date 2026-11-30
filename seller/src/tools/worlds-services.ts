import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival server services (docs/creator/03 §5 HttpService, 05 §3.10, 09 Rewards row):
 * the Http allowlist (domains an experience's SERVER scripts may call — reviewed by a person
 * before they work — and write-only secrets) and the funded Rewards pool (move available
 * Crossly Carnival earnings in, define rewards scripts grant with Rewards.grant, daily caps, grant log).
 * Depositing moves the user's real earnings: confirm the amount with the user first.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience (yours).' } as const;
const CURSOR = { type: 'string', description: 'nextCursor from the previous page.' } as const;
const LIMIT = { type: 'integer', minimum: 1, maximum: 100, description: 'Page size (default 50).' } as const;
const SECRET = { type: 'string', pattern: '^[A-Z][A-Z0-9_]{0,63}$', description: 'Secret name, UPPER_SNAKE_CASE (scripts use HttpService.secret("NAME")).' } as const;
const KINDS = ['pin', 'emote', 'decor', 'item', 'cosm', 'cbx'];
const KIND = { type: 'string', enum: KINDS, description: 'pin, emote or decor: a profile record, free to the pool; item: one of your own COSM cosmetics granted bound (cosmeticId), free; cosm: COSM, 1 COSM = 1 cent of pool; cbx: in-platform CBX worth `amount` cents.' } as const;
const AMOUNT = { type: 'integer', minimum: 1, description: 'For cosm: COSM per grant (1 COSM = 1 cent of pool); for cbx: CBX worth this many cents (USD) per grant. Ignored for pin, emote, decor and item.' } as const;
const PER_PLAYER = { type: 'integer', minimum: 1, maximum: 100, description: 'Most grants of this reward per player per UTC day.' } as const;
const REWARD_NAME = { type: 'string', maxLength: 80, description: 'Shown to players when they receive it.' } as const;
const REWARD_DESC = { type: 'string', maxLength: 500, description: 'What it is or how it is earned (shown on the player profile).' } as const;
const REWARD_IMAGE = { type: 'string', maxLength: 2000, description: 'Image URL on the Crossly CDN (https://cdn.crossly.net/...).' } as const;

export const worldsServicesTools: ToolDef[] = [
  {
    name: 'get_worlds_http_settings',
    operation: 'getWorldExperienceHttp',
    description: 'Http settings of an experience: declared domains with review state (pending/approved/rejected), secret names (never values), limits and the rules scripts run under.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/http`, {});
    },
  },
  {
    name: 'declare_worlds_http_domain',
    operation: 'createWorldExperienceHttpDomain',
    description: 'Declare a domain the experience\'s server scripts may call over HTTPS (example.com or *.example.com). A person reviews it before it works; IP addresses, internal names and Crossly domains are refused.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, domain: { type: 'string', maxLength: 260, description: 'example.com or *.example.com' }, reason: { type: 'string', maxLength: 500, description: 'Why scripts need it (shown to the reviewer).' } },
      required: ['experienceId', 'domain'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; domain: string; reason?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/http/domains`, body);
    },
  },
  {
    name: 'remove_worlds_http_domain',
    operation: 'deleteWorldExperienceHttpDomain',
    description: 'Remove a declared domain: scripts lose access at once.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, domainId: { type: 'string', format: 'uuid', description: 'From get_worlds_http_settings.' } }, required: ['experienceId', 'domainId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, domainId } = args as { experienceId: string; domainId: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/http/domains/${domainId}`);
    },
  },
  {
    name: 'set_worlds_http_secret',
    operation: 'updateWorldExperienceHttpSecret',
    description: 'Create or replace an Http secret (an API key a script sends as HttpService.secret("NAME")). Write-only: the value is never shown again. Optionally limit it to declared domains.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, name: SECRET, value: { type: 'string', minLength: 1, maxLength: 4096, description: 'The secret value.' }, hosts: { type: 'array', items: { type: 'string' }, maxItems: 50, description: 'Declared domains that may receive it (default: any approved).' } },
      required: ['experienceId', 'name', 'value'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, name, ...body } = args as { experienceId: string; name: string; value: string; hosts?: string[] };
      return apiPut(`/v1/worlds/experiences/${experienceId}/http/secrets/${name}`, body);
    },
  },
  {
    name: 'remove_worlds_http_secret',
    operation: 'deleteWorldExperienceHttpSecret',
    description: 'Delete an Http secret.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, name: SECRET }, required: ['experienceId', 'name'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, name } = args as { experienceId: string; name: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/http/secrets/${name}`);
    },
  },
  {
    name: 'get_worlds_rewards',
    operation: 'getWorldExperienceReward',
    description: 'The experience\'s funded reward pool: balance, value reserved for players, caps, today\'s grants, the reward catalogue and the published rates (1 COSM = 1 cent).',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/rewards`, {});
    },
  },
  {
    name: 'set_worlds_reward_caps',
    operation: 'updateWorldExperienceRewardPool',
    description: 'Set the reward pool\'s daily caps: total value per day (cents), value per player per day (cents), grants per player per day.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, dailyCapCents: { type: 'integer', minimum: 0, description: 'Most pool value granted per UTC day, in cents (USD).' }, playerDailyCents: { type: 'integer', minimum: 0, description: 'Most value one player may receive per UTC day, in cents (USD).' }, playerDailyGrants: { type: 'integer', minimum: 0, description: 'Most grants one player may receive per UTC day (all rewards).' } },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string };
      return apiPatch(`/v1/worlds/experiences/${experienceId}/rewards/pool`, body);
    },
  },
  {
    name: 'deposit_worlds_reward_pool',
    operation: 'createWorldExperienceRewardDeposit',
    description: 'Move the user\'s AVAILABLE Crossly Carnival earnings into the experience\'s reward pool ($1-$10,000). Real money: confirm the amount first. The same idempotencyKey never deposits twice.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, amountCents: { type: 'integer', minimum: 100, maximum: 1000000, description: 'Amount to move from available earnings, in cents (USD): 100 = $1, max 1000000 = $10,000.' }, idempotencyKey: { type: 'string', minLength: 8, maxLength: 120, description: 'Unique per intended deposit.' } },
      required: ['experienceId', 'amountCents', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; amountCents: number; idempotencyKey: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/rewards/deposits`, body);
    },
  },
  {
    name: 'close_worlds_reward_pool',
    operation: 'createWorldExperienceRewardClose',
    description: 'Close the reward pool: the unspent balance returns to the user\'s Crossly Carnival earnings; COSM/CBX already granted stays with the players.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/rewards/close`, {});
    },
  },
  {
    name: 'create_worlds_reward',
    operation: 'createWorldExperienceRewardDefinition',
    description: 'Define a reward scripts grant with Rewards.grant(player, kind, key): pin, emote, decor, item (one of the user\'s own COSM designs, cosmeticId), cosm or cbx (amount = most per grant).',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        key: { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]{0,47}$', description: 'The key scripts pass to Rewards.grant, e.g. first_win.' },
        kind: KIND,
        name: REWARD_NAME,
        description: REWARD_DESC,
        imageUrl: REWARD_IMAGE,
        cosmeticId: { type: 'string', format: 'uuid', description: 'For kind item: one of your own COSM cosmetics.' },
        amount: AMOUNT,
        perPlayerDaily: PER_PLAYER,
      },
      required: ['experienceId', 'key', 'kind', 'name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/rewards/definitions`, body);
    },
  },
  {
    name: 'update_worlds_reward',
    operation: 'updateWorldExperienceRewardDefinition',
    description: 'Edit a reward: name, description, image, amount, per-player daily cap, active. Key and kind never change.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP, rewardId: { type: 'string', format: 'uuid', description: 'From get_worlds_rewards.' }, name: REWARD_NAME, description: REWARD_DESC,
        imageUrl: REWARD_IMAGE, amount: AMOUNT, perPlayerDaily: PER_PLAYER, active: { type: 'boolean', description: 'false stops new grants of this reward.' },
      },
      required: ['experienceId', 'rewardId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, rewardId, ...body } = args as { experienceId: string; rewardId: string };
      return apiPatch(`/v1/worlds/experiences/${experienceId}/rewards/definitions/${rewardId}`, body);
    },
  },
  {
    name: 'list_worlds_reward_grants',
    operation: 'listWorldExperienceRewardGrants',
    description: 'The reward grant log, newest first (cursor-paged): reward, player sub, amount, cost, status. sub filters to one player.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, cursor: CURSOR, limit: LIMIT, sub: { type: 'string', description: 'The subject id of one player (the pairwise id your experience sees).' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...q } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/rewards/grants`, q);
    },
  },
  {
    name: 'list_worlds_reward_ledger',
    operation: 'listWorldExperienceRewardLedger',
    description: 'The reward pool\'s own ledger: deposits, grant draw-downs, refunds (cursor-paged).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, cursor: CURSOR, limit: LIMIT }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...q } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/rewards/ledger`, q);
    },
  },
];
