import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Carnival Studio — your games (docs/creator/13-CARNIVAL-STUDIO.md). One list over both engines: 3D worlds
 * (experiences, id = uuid) and Classic games (world-kit packages, id = `classic-<uuid>`).
 *
 * Rules the agent must respect and explain:
 *   - public and unlisted access need a publish a person reviewed; private and friends do not;
 *   - delete is a tombstone: hidden everywhere, restorable for 30 days, receipts and reports kept, subscriptions
 *     stop renewing. It needs the game's exact name as confirmName: never guess it, read it from carnival_list_games
 *     and confirm with the person first;
 *   - chat settings can only make a game stricter than the platform;
 *   - a transfer gives a game away: confirm the recipient's handle with the person first. Accepting moves ownership
 *     at once (earnings already credited stay with the previous owner; new sales pay the new owner).
 */
const GAME = { type: 'string', maxLength: 80, description: 'A game id from carnival_list_games: an experience uuid, or classic-<uuid> for a Classic game.' } as const;
const EXP = { type: 'string', format: 'uuid', description: 'A 3D world (experience) id from carnival_list_games.' } as const;
const PKG = { type: 'string', format: 'uuid', description: 'A Classic game package id (the uuid after classic- in its game id).' } as const;

export const worldsGamesTools: ToolDef[] = [
  {
    name: 'carnival_list_games',
    operation: 'listWorldGameMine',
    description: 'Every Crossly Carnival game you own or collaborate on, 3D worlds and Classic: status, players now, your revenue (revenueCents, USD cents from your creator ledger), open reports, your role. Archived games are hidden unless status asks for them.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 80, description: 'Words in the name or genre.' },
        status: { type: 'string', enum: ['active', 'all', 'draft', 'in_review', 'changes_requested', 'public', 'unlisted', 'friends', 'private', 'archived'], description: 'active (default) hides archived games.' },
        engine: { type: 'string', enum: ['all', 'world', 'classic'], description: 'all (default) = both engines; world = 3D worlds only; classic = Classic games only.' },
        genre: { type: 'string', maxLength: 40, description: 'Only games of this genre (obby, shopping, arena, ...; classic for Classic games).' },
        template: { type: 'string', maxLength: 40, description: 'Only 3D worlds started from this template (baseplate, obby, hangout, arena, ...).' },
        owner: { type: 'string', enum: ['all', 'mine', 'shared'], description: 'shared = games other people invited you to.' },
        flag: { type: 'string', enum: ['all', 'reports'], description: 'reports = only games with open player reports.' },
        sort: { type: 'string', enum: ['updated', 'players', 'revenue', 'name', 'created'], description: 'revenue = highest earning first.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/worlds/games/mine', args as Record<string, unknown>),
  },
  {
    name: 'carnival_game_assets_used',
    operation: 'getWorldGameMineAssetsUsed',
    description: "Everything a game's published build ships (its Assets used page): models, sounds, images, scripts, Toolbox assets and other files, each with the places that ship it. Crossly keeps no uploads library; source files stay in Crossly Studio.",
    inputSchema: { type: 'object', properties: { gameId: GAME }, required: ['gameId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/games/mine/${encodeURIComponent((args as { gameId: string }).gameId)}/assets-used`, {}),
  },
  {
    name: 'carnival_get_game',
    operation: 'getWorldGameMine',
    description: "One game's summary: status and timeline, the sub-pages you may open, players now, live servers, open reports, moderation, the latest publish and its review note, and next steps.",
    inputSchema: { type: 'object', properties: { gameId: GAME }, required: ['gameId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/games/mine/${encodeURIComponent((args as { gameId: string }).gameId)}`, {}),
  },
  {
    name: 'carnival_set_access',
    operation: 'createWorldExperienceAccess',
    description: 'Who can play a 3D world: private (you, collaborators, playtesters), friends, unlisted (anyone with the link) or public. Public and unlisted need a reviewed publish first.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, visibility: { type: 'string', enum: ['private', 'friends', 'unlisted', 'public'], description: 'private = you, collaborators and playtesters; friends = also your friends; unlisted = anyone with the link; public = listed in Carnival (unlisted and public need a reviewed publish).' } },
      required: ['experienceId', 'visibility'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, visibility } = args as { experienceId: string; visibility: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/access`, { visibility });
    },
  },
  {
    name: 'carnival_list_playtesters',
    operation: 'listWorldExperiencePlaytesters',
    description: 'People who may join a 3D world while it is private.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/experiences/${(args as { experienceId: string }).experienceId}/playtesters`, {}),
  },
  {
    name: 'carnival_add_playtester',
    operation: 'createWorldExperiencePlaytester',
    description: 'Let a person (by Crossly handle) join a 3D world while it is private. At most 200 per game.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, handle: { type: 'string', maxLength: 61, description: 'Their Crossly handle, with or without @.' } },
      required: ['experienceId', 'handle'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, handle } = args as { experienceId: string; handle: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/playtesters`, { handle });
    },
  },
  {
    name: 'carnival_remove_playtester',
    operation: 'deleteWorldExperiencePlaytester',
    description: 'Remove a playtester from a 3D world.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, userId: { type: 'string', format: 'uuid', description: 'From carnival_list_playtesters.' } },
      required: ['experienceId', 'userId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, userId } = args as { experienceId: string; userId: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/playtesters/${userId}`);
    },
  },
  {
    name: 'carnival_get_chat',
    operation: 'getWorldExperienceChatSetting',
    description: "A 3D world's text chat setting (on or off) and its filter level (standard or strict). Read it before carnival_set_chat.",
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/experiences/${encodeURIComponent((args as { experienceId: string }).experienceId)}/chat-settings`, {}),
  },
  {
    name: 'carnival_set_chat',
    operation: 'updateWorldExperienceChatSetting',
    description: 'Text chat in a 3D world: turn it off, or use the strict filter for everyone. Never looser than the platform.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, textChat: { type: 'boolean', description: 'false turns text chat off in this world; true leaves it on (the platform setting still applies).' }, filter: { type: 'string', enum: ['standard', 'strict'], description: 'standard = the platform chat filter; strict = the stricter filter for every player.' } },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; textChat?: boolean; filter?: string };
      return apiPut(`/v1/worlds/experiences/${experienceId}/chat-settings`, body);
    },
  },
  {
    name: 'carnival_set_access_limits',
    operation: 'updateWorldExperienceAccessLimit',
    description: "Limit who can play a 3D world: crewOnly (only members of the owner's crew; playtesters still get in) and countryMode all | allow | block with ISO country codes. The owner and team are never limited. Read the current limits with carnival_get_access_limits first.",
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        crewOnly: { type: 'boolean', description: "true = only members of the owner's crew may play (playtesters still get in); false = no crew limit." },
        countryMode: { type: 'string', enum: ['all', 'allow', 'block'], description: 'all = every country; allow = only the listed countries; block = every country except the listed ones.' },
        countries: { type: 'array', items: { type: 'string', pattern: '^[A-Za-z]{2}$' }, maxItems: 60, description: 'ISO 3166-1 alpha-2 country codes (e.g. US, GB) the allow or block mode applies to, up to 60.' },
      },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPut(`/v1/worlds/experiences/${experienceId}/access-limits`, body);
    },
  },
  {
    name: 'carnival_get_access_limits',
    operation: 'getWorldExperienceAccessLimit',
    description: "A 3D world's crew-only and country limits, and the owner's crew.",
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/experiences/${(args as { experienceId: string }).experienceId}/access-limits`, {}),
  },
  {
    name: 'carnival_game_localization_get',
    operation: 'getWorldExperienceLocalization',
    description: "A 3D world's translations: per language its name, description and in-game strings (key -> text), the English source (the game's Details and string table) and, per language, what it still misses.",
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/experiences/${(args as { experienceId: string }).experienceId}/localization`, {}),
  },
  {
    name: 'carnival_game_localization_save',
    operation: 'updateWorldExperienceLocalization',
    description: 'Save translations for a 3D world. `locales` maps a language code (es, fr, pt-BR, ja, zh-CN ...) to { name, description, strings: { key: text } }. Each language sent REPLACES that language (send it whole: read it with carnival_game_localization_get first); the others stay. `en` holds the source string table; its name and description are the Details and cannot be set here.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        locales: {
          type: 'object',
          description: 'Language code -> its whole entry.',
          additionalProperties: {
            type: 'object',
            properties: {
              name: { type: ['string', 'null'], maxLength: 80, description: 'The game name in this language (null = not translated).' },
              description: { type: ['string', 'null'], maxLength: 4000 },
              strings: { type: 'object', additionalProperties: { type: 'string', maxLength: 1000 }, description: 'In-game string key -> text (keys start with a letter; letters, digits, _ . -).' },
            },
            additionalProperties: false,
          },
        },
      },
      required: ['experienceId', 'locales'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, locales } = args as { experienceId: string; locales: Record<string, unknown> };
      return apiPut(`/v1/worlds/experiences/${experienceId}/localization`, { locales });
    },
  },
  {
    name: 'carnival_game_localization_remove',
    operation: 'deleteWorldExperienceLocalization',
    description: "Remove one language from a 3D world's translations (its name, description and strings).",
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, locale: { type: 'string', description: 'The language code, e.g. es or pt-BR.' } },
      required: ['experienceId', 'locale'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, locale } = args as { experienceId: string; locale: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/localization/${encodeURIComponent(locale)}`);
    },
  },
  {
    name: 'carnival_game_localization_import',
    operation: 'createWorldExperienceLocalizationImport',
    description: 'Import translations from a CSV sheet: a "key" column, then one column per language code (en first is usual); rows @name and @description carry the game listing, every other row is a string key. dryRun: true previews the issues (line, column) without saving; an error refuses the whole import; each language column in the sheet replaces that language.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, csv: { type: 'string', description: 'The sheet as CSV text.' }, dryRun: { type: 'boolean', description: 'true = only report the issues (line, column); nothing is saved.' } },
      required: ['experienceId', 'csv'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; csv: string; dryRun?: boolean };
      return apiPost(`/v1/worlds/experiences/${experienceId}/localization/import`, body);
    },
  },
  {
    name: 'carnival_game_localization_export',
    operation: 'getWorldExperienceLocalizationExport',
    description: "A 3D world's translations as one CSV sheet (key, en, then each language; rows @name and @description first), the same sheet the web's Export CSV writes. `locales` picks the columns after English.",
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, locales: { type: 'array', items: { type: 'string' }, description: 'Language codes for the columns after English, e.g. ["es", "pt-BR"]. Omit for every added language.' } },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, locales } = args as { experienceId: string; locales?: string[] };
      return apiGet(`/v1/worlds/experiences/${experienceId}/localization/export`, locales?.length ? { locales: locales.join(',') } : {});
    },
  },
  {
    name: 'carnival_get_showcase',
    operation: 'getWorldExperienceShowcase',
    description: "The listings a 3D world's game page showcases, and the owner's live Crossly listings that can be picked.",
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/experiences/${(args as { experienceId: string }).experienceId}/showcase`, {}),
  },
  {
    name: 'carnival_set_showcase',
    operation: 'updateWorldExperienceShowcase',
    description: "Set the listings a 3D world's game page showcases: listingIds are Crossly shop slugs of the owner's own live listings (from carnival_get_showcase candidates), max 12, in display order. An empty list shows none.",
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, listingIds: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 12, description: "Crossly shop slugs of the owner's own live listings, in display order, up to 12; [] shows none." } },
      required: ['experienceId', 'listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, listingIds } = args as { experienceId: string; listingIds: string[] };
      return apiPut(`/v1/worlds/experiences/${experienceId}/showcase`, { listingIds });
    },
  },
  {
    name: 'carnival_get_maturity',
    operation: 'getWorldExperienceMaturity',
    description: "A 3D world's content maturity questionnaire: the questions, current answers, the rating players see and any rating waiting for the next publish.",
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/experiences/${(args as { experienceId: string }).experienceId}/maturity`, {}),
  },
  {
    name: 'carnival_set_maturity',
    operation: 'updateWorldExperienceMaturity',
    description: 'Answer the content maturity questionnaire (keys from carnival_get_maturity questions). Answer truthfully from what the person tells you, never guess. A stricter rating applies now; a looser or first Mature rating waits for the next reviewed publish (takesEffect in the reply).',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, answers: { type: 'object', additionalProperties: true, description: 'Question key → answer, keys and allowed answers as carnival_get_maturity lists them.' } },
      required: ['experienceId', 'answers'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, answers } = args as { experienceId: string; answers: Record<string, unknown> };
      return apiPut(`/v1/worlds/experiences/${experienceId}/maturity`, { answers });
    },
  },
  {
    name: 'carnival_set_changelog',
    operation: 'updateWorldExperiencePlaceVersionNote',
    description: "Edit a release version's changelog (the notes shown under What's new on the game page), up to 2000 characters. Version ids come from the place's versions.",
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        placeId: { type: 'string', format: 'uuid', description: 'The place (level) of the game the version belongs to.' },
        versionId: { type: 'string', format: 'uuid', description: "The release version whose changelog to edit, from the place's versions." },
        notes: { type: 'string', maxLength: 2000, description: "The changelog text shown under What's new, up to 2000 characters; replaces the old notes." },
      },
      required: ['experienceId', 'placeId', 'versionId', 'notes'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, placeId, versionId, notes } = args as { experienceId: string; placeId: string; versionId: string; notes: string };
      return apiPut(`/v1/worlds/experiences/${experienceId}/places/${placeId}/versions/${versionId}/notes`, { notes });
    },
  },
  {
    name: 'carnival_restore_game',
    description: 'Restore an archived game, or a deleted one within 30 days. It comes back private. For a Classic game pass packageId instead.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, packageId: PKG }, additionalProperties: false },
    handler: (args) => {
      const { experienceId, packageId } = args as { experienceId?: string; packageId?: string };
      if (packageId) return apiPost(`/v1/world/games/packages/${packageId}/restore`, {});
      if (!experienceId) throw new Error('Pass experienceId (a 3D world) or packageId (a Classic game).');
      return apiPost(`/v1/worlds/experiences/${experienceId}/restore`, {});
    },
  },
  {
    name: 'carnival_delete_game',
    description:
      'Delete a game. A tombstone: hidden everywhere, restorable for 30 days, receipts and reports kept, subscriptions stop renewing. ' +
      "Ask the person to confirm first. confirmName must be the game's exact name. For a Classic game pass packageId instead of experienceId.",
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, packageId: PKG, confirmName: { type: 'string', maxLength: 80, description: "The game's name, typed back." } },
      required: ['confirmName'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, packageId, confirmName } = args as { experienceId?: string; packageId?: string; confirmName: string };
      if (packageId) return apiDelete(`/v1/world/games/packages/${packageId}`, undefined, undefined, { confirmName });
      if (!experienceId) throw new Error('Pass experienceId (a 3D world) or packageId (a Classic game).');
      return apiDelete(`/v1/worlds/experiences/${experienceId}`, undefined, undefined, { confirmName });
    },
  },
  {
    name: 'carnival_request_transfer',
    operation: 'createWorldExperienceTransferRequest',
    description:
      'Ask another Crossly account to take over a 3D game you own (Settings > Danger zone > Transfer ownership). to = their Crossly handle or account email. ' +
      'Nothing moves until they accept; one waiting request per game; it expires after 14 days. Confirm the recipient with the person first.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, to: { type: 'string', maxLength: 254, description: 'Their Crossly handle (with or without @) or the email of their account.' }, note: { type: 'string', maxLength: 500, description: 'A short message shown with the request.' } },
      required: ['experienceId', 'to'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; to: string; note?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/transfer-requests`, body);
    },
  },
  {
    name: 'carnival_list_transfers',
    operation: 'listWorldTransferRequests',
    description: 'Ownership transfer requests you were asked (incoming) or sent (outgoing), newest first, each with the actions you may take (accept, decline, cancel).',
    inputSchema: {
      type: 'object',
      properties: {
        direction: { type: 'string', enum: ['all', 'incoming', 'outgoing'], description: 'incoming = requests asking you to take a game; outgoing = requests you sent; all = both.' },
        status: { type: 'string', enum: ['all', 'pending', 'accepted', 'declined', 'cancelled', 'expired'], description: 'Only requests in this state: pending (awaiting an answer), accepted, declined, cancelled (by the sender), expired (unanswered in time); all = every state.' },
        experienceId: EXP,
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/worlds/transfer-requests', args as Record<string, unknown>),
  },
  {
    name: 'carnival_get_transfer',
    operation: 'getWorldTransferRequest',
    description: 'One ownership transfer request: the game, who asked whom, its status, when it expires and the actions you may take.',
    inputSchema: { type: 'object', properties: { requestId: { type: 'string', format: 'uuid', description: 'From carnival_list_transfers.' } }, required: ['requestId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/transfer-requests/${(args as { requestId: string }).requestId}`, {}),
  },
  {
    name: 'carnival_decide_transfer',
    description:
      'Answer an ownership transfer request: accept or decline one asked of you, or cancel one you sent. Accepting makes the game yours at once ' +
      '(needs a creator plan slot; refused while a publish is in review). Ask the person before accepting or declining.',
    inputSchema: {
      type: 'object',
      properties: { requestId: { type: 'string', format: 'uuid', description: 'From carnival_list_transfers.' }, decision: { type: 'string', enum: ['accept', 'decline', 'cancel'], description: 'accept = take ownership of a game offered to you; decline = refuse it; cancel = withdraw a request you sent.' } },
      required: ['requestId', 'decision'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { requestId, decision } = args as { requestId: string; decision: 'accept' | 'decline' | 'cancel' };
      if (decision === 'accept') return apiPost(`/v1/worlds/transfer-requests/${requestId}/accept`, {});
      if (decision === 'decline') return apiPost(`/v1/worlds/transfer-requests/${requestId}/decline`, {});
      return apiPost(`/v1/worlds/transfer-requests/${requestId}/cancel`, {});
    },
  },
];
