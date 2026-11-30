import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Carnival Studio (docs/creator/04 §7–§9): the Studio's drafts, checks
 * and the seven-step publish (checks → details → rating → access → money
 * review → moderation → rollout), rollouts, rollback and cloud playtests.
 * Same rules as the web Studio. Publishing and rollouts change what players
 * get: confirm with the user before calling submit or rollout.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const PLACE = { type: 'string', format: 'uuid', description: 'The place.' } as const;
const REQ = { type: 'string', format: 'uuid', description: 'The publish (from start_worlds_publish).' } as const;
const PROJECT = {
  type: 'object',
  description: '{ world: { name, maxPlayers?, tickRate? }, place: crossly-place/1 document, files?: [{ path, text }] }',
  properties: { world: { type: 'object', description: '{ name, maxPlayers?, tickRate? }' }, place: { type: 'object', description: 'The crossly-place/1 document.' }, files: { type: 'array', description: 'Other project files carried through untouched: [{ path, text }].' } },
  required: ['world', 'place'],
} as const;
const ANSWERS = {
  type: 'object',
  description: 'Rating questionnaire (answers that rate Mature cannot publish).',
  properties: {
    violence: { type: 'string', enum: ['none', 'cartoon', 'realistic', 'gore'], description: 'Violence shown: none, cartoon, realistic or gore.' },
    blood: { type: 'string', enum: ['none', 'mild', 'strong'], description: 'Blood shown: none, mild or strong.' },
    fear: { type: 'string', enum: ['none', 'mild', 'strong'], description: 'Frightening content: none, mild or strong.' },
    crudeHumour: { type: 'string', enum: ['none', 'mild', 'strong'], description: 'Crude humour: none, mild or strong.' },
    language: { type: 'string', enum: ['none', 'mild', 'strong'], description: 'Bad language: none, mild or strong.' },
    romance: { type: 'string', enum: ['none', 'mild', 'sexual'], description: 'Romance: none, mild or sexual.' },
    substances: { type: 'string', enum: ['none', 'references', 'use'], description: 'Drugs, alcohol or tobacco: none, references or use.' },
    simulatedGambling: { type: 'boolean', description: 'Simulated gambling (chance games for in-experience items).' },
    userInteraction: { type: 'boolean', description: 'Players can chat or interact with each other.' },
    purchases: { type: 'boolean', description: 'The experience sells things.' },
  },
} as const;

export const worldsStudioTools: ToolDef[] = [
  {
    name: 'get_worlds_draft',
    operation: 'getWorldExperiencePlaceDraft',
    description: 'The Studio draft of a place ({ world, place } and its revision). Falls back to the current version, or an empty place.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/draft`, {});
    },
  },
  {
    name: 'save_worlds_draft',
    operation: 'updateWorldExperiencePlaceDraft',
    description: 'Save a place draft. baseRevision is the revision you read (0 if none); 409 draft_conflict means someone saved since: read it again and merge.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, project: PROJECT, baseRevision: { type: 'integer', minimum: 0, description: 'The draft revision you read (0 when there was none).' } }, required: ['experienceId', 'placeId', 'project', 'baseRevision'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, project, baseRevision } = args as { experienceId: string; placeId: string; project: unknown; baseRevision: number };
      return apiPut(`/v1/worlds/experiences/${experienceId}/places/${placeId}/draft`, { project, baseRevision });
    },
  },
  {
    name: 'check_worlds_place',
    operation: 'createWorldExperiencePlaceCheck',
    description: 'Run the publish checks (script lint rules, device budgets, shop objects bound to your own live listings) on a project. Writes nothing.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, project: PROJECT }, required: ['experienceId', 'placeId', 'project'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, project } = args as { experienceId: string; placeId: string; project: unknown };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/checks`, { project });
    },
  },
  {
    name: 'cloud_test_worlds_place',
    operation: 'createWorldExperiencePlaceTest',
    description: 'Cloud playtest: a private test version of the saved draft on a real fleet server (only you can join; never live). Returns a join ticket, or status starting.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/test`, {});
    },
  },
  {
    name: 'list_worlds_publishes',
    operation: 'listWorldExperiencePlacePublishes',
    description: 'Publishes of a place, newest first: state, checks, rating, access, review note, rollout percent.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/publishes`, {});
    },
  },
  {
    name: 'start_worlds_publish',
    operation: 'createWorldExperiencePlacePublish',
    description: 'Publish step 1: run the checks and freeze a version (the saved Studio draft, or versionId of an uploaded bundle). Blocking problems refuse with the list.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, versionId: { type: 'string', format: 'uuid', description: 'An uploaded version to publish (omit to publish the saved Studio draft).' }, notes: { type: 'string', maxLength: 2000, description: 'Release notes players and reviewers see (at most 2000 characters).' } }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, ...body } = args as { experienceId: string; placeId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/publishes`, body);
    },
  },
  {
    name: 'get_worlds_publish',
    operation: 'getWorldExperiencePublish',
    description: 'One publish: state, review lane and due time, reviewer note, rollout.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, requestId: REQ }, required: ['experienceId', 'requestId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, requestId } = args as { experienceId: string; requestId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/publishes/${requestId}`, {});
    },
  },
  {
    name: 'update_worlds_publish',
    operation: 'updateWorldExperiencePublish',
    description: 'Publish steps 2 to 5 (before submitting): details (name, description, genre, tags, maxPlayers, devices, iconUrl, notes), rating answers, access (private, friends, unlisted, public), moneyAcknowledged.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, requestId: REQ, details: { type: 'object', description: 'Step 2: { name, description, genre, tags, maxPlayers, devices, iconUrl, notes } (any subset).' }, ratingAnswers: ANSWERS, access: { type: 'string', enum: ['private', 'friends', 'unlisted', 'public'], description: 'Step 4: private (only you), friends (your friends), unlisted (anyone with the link), public (discovery).' }, moneyAcknowledged: { type: 'boolean', description: 'Step 5: true confirms you reviewed what this version sells and its prices.' } },
      required: ['experienceId', 'requestId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, requestId, ...body } = args as { experienceId: string; requestId: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/experiences/${experienceId}/publishes/${requestId}`, body);
    },
  },
  {
    name: 'submit_worlds_publish',
    operation: 'createWorldExperiencePublishSubmit',
    description: 'Publish step 6: moderation. First public publishes and script changes go to a person (24 h); layout-only and private publishes are approved automatically. Confirm with the user first.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, requestId: REQ }, required: ['experienceId', 'requestId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, requestId } = args as { experienceId: string; requestId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/publishes/${requestId}/submit`, {});
    },
  },
  {
    name: 'rollout_worlds_publish',
    operation: 'createWorldExperiencePublishRollout',
    description: 'Publish step 7: serve the approved version to percent (1 to 100) of new joins; 100 makes it current. Crash-heavy rollouts halt themselves. Confirm with the user first.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, requestId: REQ, percent: { type: 'integer', minimum: 1, maximum: 100, description: 'Percent of new joins (1-100) that get the new version; 100 makes it current.' } }, required: ['experienceId', 'requestId', 'percent'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, requestId, percent } = args as { experienceId: string; requestId: string; percent: number };
      return apiPost(`/v1/worlds/experiences/${experienceId}/publishes/${requestId}/rollout`, { percent });
    },
  },
  {
    name: 'halt_worlds_publish',
    operation: 'createWorldExperiencePublishHalt',
    description: 'Stop a rollout: new joins go back to the current version.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, requestId: REQ, reason: { type: 'string', maxLength: 500, description: 'Why you stopped it (kept on the publish, at most 500 characters).' } }, required: ['experienceId', 'requestId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, requestId, reason } = args as { experienceId: string; requestId: string; reason?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/publishes/${requestId}/halt`, reason ? { reason } : {});
    },
  },
  {
    name: 'cancel_worlds_publish',
    operation: 'createWorldExperiencePublishCancel',
    description: 'Give up a publish that is not live yet.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, requestId: REQ }, required: ['experienceId', 'requestId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, requestId } = args as { experienceId: string; requestId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/publishes/${requestId}/cancel`, {});
    },
  },
  {
    name: 'rollback_worlds_place',
    operation: 'createWorldExperiencePlaceVersionRollback',
    description: 'Make an earlier reviewed version of a place current again.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, versionId: { type: 'string', format: 'uuid', description: 'An earlier reviewed version of this place (list_worlds_versions).' } }, required: ['experienceId', 'placeId', 'versionId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, versionId } = args as { experienceId: string; placeId: string; versionId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/versions/${versionId}/rollback`, {});
    },
  },
  {
    name: 'list_worlds_shop_listings',
    operation: 'listWorldShopListings',
    description: 'Your live Crossly listings that a world can show and sell (Listing Display, Try-On Mirror and Checkout Kiosk bind to their id).',
    inputSchema: { type: 'object', properties: { q: { type: 'string', maxLength: 80, description: 'Search your listings by title (at most 80 characters).' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Listings per page (1-100).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/worlds/shop-listings', args as Record<string, unknown>),
  },
];
