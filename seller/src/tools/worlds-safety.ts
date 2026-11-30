import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival safety (docs/creator/07-SAFETY, 09 §4.12–4.13): the Policy
 * the platform enforces for this account, reporting, an experience's ban
 * list (players by pairwise sub, never account ids), its moderation status,
 * the reports about it (PII-scrubbed) and appeals of Crossly's actions.
 * Banning removes a real person from the experience: confirm with the user
 * before calling ban_worlds_player.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience (yours).' } as const;
const SUB = { type: 'string', description: 'The player\'s pairwise sub in this experience (Player.Sub; never an account id).' } as const;
const CURSOR = { type: 'string', description: 'nextCursor from the previous page.' } as const;
const LIMIT = { type: 'integer', minimum: 1, maximum: 100, description: 'Page size (default 50).' } as const;
const REASONS = ['harassment', 'hate', 'sexual', 'grooming', 'violent_threat', 'self_harm', 'scam', 'cheating', 'impersonation', 'personal_info', 'inappropriate_content', 'ip_infringement', 'spam', 'other'];

export const worldsSafetyTools: ToolDef[] = [
  {
    name: 'get_worlds_policy',
    operation: 'getWorldPolicyMe',
    description: 'What this account may do in Crossly experiences here, by age and region: chat level, purchases, paid random items, trading, links, ads, contests, rating ceiling — with the reason for each "no".',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/policy/me', {}),
  },
  {
    name: 'report_worlds_content',
    operation: 'createWorldReport',
    description: 'Report a player (targetSub), the experience, an object (targetInstanceId) or a chat line (chatLineId) in a Crossly experience. Crossly attaches the server, place version and its own chat log.',
    inputSchema: {
      type: 'object',
      properties: {
        targetKind: { type: 'string', enum: ['player', 'experience', 'object', 'chat_line'], description: 'What is being reported.' },
        experienceId: { type: 'string', format: 'uuid', description: 'The experience it happened in.' },
        serverId: { type: 'string', description: 'The server it happened on (required except for an experience report).' },
        targetSub: { type: 'string', description: 'player: the reported player\'s sub.' },
        targetInstanceId: { type: 'integer', minimum: 1, description: 'object: the instance id.' },
        chatLineId: { type: 'string', description: 'chat_line: the line id.' },
        reason: { type: 'string', enum: REASONS, description: 'Why.' },
        detail: { type: 'string', maxLength: 1000, description: 'What happened (required for "other").' },
      },
      required: ['targetKind', 'experienceId', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/worlds/reports', args),
  },
  {
    name: 'get_worlds_moderation',
    operation: 'getWorldExperienceModeration',
    description: 'Moderation status of your experience: holds (unlisted / taken down), the latest review, the automated script/asset scan, strikes, trusted-lane status, open reports and live bans.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/moderation`, {});
    },
  },
  {
    name: 'list_worlds_reports',
    operation: 'listWorldExperienceModerationReports',
    description: 'Reports about your experience, newest first (cursor-paged). Reporter identity, account ids and other players\' words are removed.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, cursor: CURSOR, limit: LIMIT }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...q } = args as { experienceId: string; cursor?: string; limit?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/moderation/reports`, q);
    },
  },
  {
    name: 'appeal_worlds_action',
    operation: 'createWorldExperienceModerationAppeal',
    description: 'Appeal Crossly\'s action on your experience (takedown, unlist or strike) within 6 months (183 days); a different reviewer answers.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, actionId: { type: 'string', format: 'uuid', description: 'The action (from get_worlds_moderation actions).' }, statement: { type: 'string', minLength: 20, maxLength: 4000, description: 'Why the action was wrong.' } },
      required: ['experienceId', 'actionId', 'statement'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; actionId: string; statement: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/moderation/appeals`, body);
    },
  },
  {
    name: 'list_worlds_game_appeals',
    operation: 'getWorldExperienceModerationAppeal',
    description:
      "What you can appeal on your game and every appeal of it: targets (Crossly's actions, a moderation hold, versions rejected at review, blocked assets; each with appealableUntil and its latest appeal) and appeals (status open, upheld or overturned, with the reviewer's note).",
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/moderation/appeals`, {});
    },
  },
  {
    name: 'file_worlds_game_appeal',
    operation: 'createWorldExperienceModerationAppeal',
    description:
      'Appeal one moderation decision on your game within 6 months (183 days): pick kind + targetId from list_worlds_game_appeals targets, give a reason and up to 5 https evidence links. One open appeal per decision; a different reviewer answers and you are notified.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        kind: { type: 'string', enum: ['action', 'game', 'version', 'asset'], description: 'What is appealed (the target\'s kind).' },
        targetId: { type: 'string', maxLength: 128, description: 'The target\'s targetId: action id, game id, publish request id or sha256.' },
        reason: { type: 'string', minLength: 20, maxLength: 4000, description: 'Why the decision is wrong.' },
        evidence: { type: 'array', items: { type: 'string', format: 'uri', maxLength: 500 }, maxItems: 5, description: 'https links: screenshots, a video, the asset\'s licence.' },
      },
      required: ['experienceId', 'kind', 'targetId', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; kind: string; targetId: string; reason: string; evidence?: string[] };
      return apiPost(`/v1/worlds/experiences/${experienceId}/moderation/appeals`, body);
    },
  },
  {
    name: 'list_worlds_appeals',
    operation: 'listWorldAppeals',
    description: 'Your appeals of Crossly safety actions and their decisions.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/appeals', {}),
  },
  {
    name: 'list_worlds_bans',
    operation: 'listWorldExperienceBans',
    description: 'Players banned from your experience (by sub), oldest first (cursor-paged).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, cursor: CURSOR, limit: LIMIT }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...q } = args as { experienceId: string; cursor?: string; limit?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/bans`, q);
    },
  },
  {
    name: 'ban_worlds_player',
    operation: 'createWorldExperienceBan',
    description: 'Ban a player (by sub) from your experience. Enforced at join and on every running server. Confirm with the user first.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        sub: SUB,
        duration: { type: ['integer', 'null'], minimum: 60, description: 'Seconds (60 to 10 years); null for permanent.' },
        reason: { type: 'string', minLength: 3, maxLength: 500, description: 'Why (kept for your team and Crossly reviewers).' },
        displayReason: { type: 'string', maxLength: 200, description: 'What the player sees.' },
        applyToAlts: { type: 'boolean', description: 'Ask Crossly to carry the ban to this player\'s linked accounts (bans of 7 days or more).' },
      },
      required: ['experienceId', 'sub', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/bans`, body);
    },
  },
  {
    name: 'get_worlds_ban',
    operation: 'getWorldExperienceBan',
    description: 'The live ban on one player of your experience (404 when none).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, sub: SUB }, required: ['experienceId', 'sub'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, sub } = args as { experienceId: string; sub: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/bans/${sub}`, {});
    },
  },
  {
    name: 'unban_worlds_player',
    operation: 'deleteWorldExperienceBan',
    description: 'Lift your experience\'s ban on a player. Bans placed by Crossly safety are lifted only by appeal.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, sub: SUB }, required: ['experienceId', 'sub'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, sub } = args as { experienceId: string; sub: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/bans/${sub}`);
    },
  },
];
