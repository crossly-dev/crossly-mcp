import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival (docs/creator/03, 09 §4.1–4.4): build an experience, upload a
 * place's project folder as a version, publish it, open it, watch its servers,
 * and join one as yourself. Writes need a Starter plan or higher (402
 * plan_required / creator_limit_reached — get_creator_entitlements first).
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const PLACE = { type: 'string', format: 'uuid', description: 'The place.' } as const;

const BUNDLE_FORMAT = 'crossly-worlds-project/1';
const TEXT_EXT = /\.(json|ts|js|mts|md|txt)$/i;
const SKIP = new Set(['node_modules', '.git', 'dist', '.crossly']);

/** A place project folder as a version bundle: the same files `crossly worlds publish` sends. */
export async function packFolder(folder: string): Promise<{ format: string; files: Array<{ path: string; text: string }> }> {
  const files: Array<{ path: string; text: string }> = [];
  const walk = async (dir: string): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (TEXT_EXT.test(e.name)) files.push({ path: relative(folder, full).split(sep).join('/'), text: await readFile(full, 'utf8') });
    }
  };
  await walk(folder);
  if (!files.some((f) => f.path === 'world.json')) throw new Error(`${folder} has no world.json (start one with \`crossly worlds init\`)`);
  if (!files.some((f) => f.path === 'place.json')) throw new Error(`${folder} has no place.json`);
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { format: BUNDLE_FORMAT, files };
}

const EXPERIENCE_FIELDS = {
  name: { type: 'string', maxLength: 80, description: 'The experience name players see (at most 80 characters, text-filtered).' },
  description: { type: 'string', maxLength: 4000, description: 'What it is and how to play (at most 4000 characters, text-filtered).' },
  genre: { type: 'string', enum: ['hangout', 'obby', 'adventure', 'roleplay', 'shopping', 'social', 'sports', 'strategy', 'simulation', 'other'], description: 'Where it sorts in discovery: hangout (social space), obby (obstacle course), adventure, roleplay, shopping, social, sports, strategy, simulation, or other.' },
  rating: { type: 'string', enum: ['everyone', 'teen', 'mature'], description: 'Audience rating: everyone (all ages), teen (13+) or mature (17+, ID-verified viewers who opted in; only an ID-verified adult may set it). The questionnaire decides the floor; you may only rate stricter.' },
  iconUrl: { type: ['string', 'null'], description: 'https URL of the icon.' },
} as const;

const PLACE_FIELDS = {
  name: { type: 'string', maxLength: 60, description: 'The place name (at most 60 characters).' },
  maxPlayers: { type: 'integer', minimum: 1, maximum: 50, description: 'Players one server of this place holds (1-50).' },
  fillTargetPct: { type: 'integer', minimum: 40, maximum: 100, description: 'How full the matchmaker fills a server before preferring another (default 80).' },
  socialSlots: { type: 'integer', minimum: 0, maximum: 50, description: 'Seats kept for friends of people inside (default 4).' },
  emptyShutdownS: { type: 'integer', minimum: 0, maximum: 300, description: 'Seconds an empty server waits before stopping (default 30).' },
} as const;

// The Carnival Plaza launcher and a Classic (MML) game's lifecycle (docs/creator/06, 02 §8):
// CLI `crossly worlds launcher`, `crossly worlds classic-versions` (or `classic versions`).
const ID_ARG = { type: 'string', format: 'uuid', description: 'Your game package id (list_my_world_game_packages).' } as const;
const SEMVER_ARG = { type: 'string', pattern: '^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$', description: 'The version, semver (1.0.0).' } as const;

export const worldsTools: ToolDef[] = [
  {
    name: 'list_worlds_experiences',
    operation: 'listWorldExperiences',
    description: 'Your Crossly Carnival experiences, newest first (cursor-paged).',
    inputSchema: { type: 'object', properties: { cursor: { type: 'string', description: 'pagination.nextCursor from the previous page.' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Experiences per page (1-100).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/worlds/experiences', args as Record<string, unknown>),
  },
  {
    name: 'create_worlds_experience',
    operation: 'createWorldExperience',
    description: 'Create a Crossly Carnival experience (with a start place, no version yet). Counts against your plan\'s experience limit.',
    inputSchema: { type: 'object', properties: EXPERIENCE_FIELDS, required: ['name'], additionalProperties: false },
    handler: (args) => apiPost('/v1/worlds/experiences', args),
  },
  {
    name: 'get_worlds_experience',
    operation: 'getWorldExperience',
    description: 'One of your experiences: its places (and which version is live), live CCU and server count.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}`, {});
    },
  },
  {
    name: 'update_worlds_experience',
    operation: 'updateWorldExperience',
    description: 'Edit an experience: name, description, genre, rating (everyone/teen) or icon.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, ...EXPERIENCE_FIELDS }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...rest } = args as { experienceId: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}`, rest);
    },
  },
  {
    name: 'set_worlds_experience_state',
    description: 'Open an experience to players (needs a published start place), close it (only you can join), or archive it (closed, servers drain, plan slot freed, data kept).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, state: { type: 'string', enum: ['open', 'close', 'archive'], description: 'open: anyone may join (needs a published start place); close: only you can join; archive: closed, servers drain, the plan slot is freed, data kept.' } }, required: ['experienceId', 'state'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, state } = args as { experienceId: string; state: 'open' | 'close' | 'archive' };
      // One literal path per state (the parity scanner reads each).
      if (state === 'open') return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/open`, {});
      if (state === 'close') return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/close`, {});
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/archive`, {});
    },
  },
  {
    name: 'list_worlds_places',
    operation: 'listWorldExperiencePlaces',
    description: 'The places of an experience, start place first, with each one\'s live version id.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places`, {});
    },
  },
  {
    name: 'create_worlds_place',
    operation: 'createWorldExperiencePlace',
    description: 'Add a place (a map) to an experience — at most 10 per experience in this phase.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, ...PLACE_FIELDS }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...rest } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places`, rest);
    },
  },
  {
    name: 'update_worlds_place',
    operation: 'updateWorldExperiencePlace',
    description: "Change a place's settings: name, max players, fill target, social slots, empty shutdown.",
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, ...PLACE_FIELDS }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, ...rest } = args as { experienceId: string; placeId: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places/${encodeURIComponent(placeId)}`, rest);
    },
  },
  {
    name: 'set_worlds_start_place',
    operation: 'createWorldExperiencePlaceStart',
    description: 'Make a place the one players arrive in when they join the experience.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places/${encodeURIComponent(placeId)}/start`, {});
    },
  },
  {
    name: 'list_worlds_versions',
    operation: 'listWorldExperiencePlaceVersions',
    description: 'Version history of a place, newest first; `current` marks the live one.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiGet(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places/${encodeURIComponent(placeId)}/versions`, {});
    },
  },
  {
    name: 'upload_worlds_place_folder',
    description: 'Upload a place project folder on this machine (world.json, place.json, src/**) as a new version of a place. With publish=true it also starts the publish (checks + freeze); review and the staged rollout follow (update_worlds_publish, submit_worlds_publish, rollout_worlds_publish).',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        placeId: PLACE,
        folder: { type: 'string', description: 'Absolute path of the project folder.' },
        notes: { type: 'string', maxLength: 2000, description: 'Release notes for this version (at most 2000 characters).' },
        publish: { type: 'boolean', description: 'Also start publishing it (step 1: checks + freeze). Finish with update_worlds_publish, submit_worlds_publish and rollout_worlds_publish.' },
      },
      required: ['experienceId', 'placeId', 'folder'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { experienceId, placeId, folder, notes, publish } = args as { experienceId: string; placeId: string; folder: string; notes?: string; publish?: boolean };
      const uploaded = await apiPost<{ data: { id: string } }>(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places/${encodeURIComponent(placeId)}/versions`, { bundle: await packFolder(folder), notes });
      if (!publish) return uploaded;
      // Publishing goes through the same seven steps as Studio: this runs step 1 (checks + freeze);
      // continue with update_worlds_publish, submit_worlds_publish and rollout_worlds_publish.
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places/${encodeURIComponent(placeId)}/publishes`, { versionId: uploaded.data.id, notes });
    },
  },
  {
    name: 'publish_worlds_version',
    operation: 'createWorldExperiencePlaceVersionPublish',
    description: 'Make an earlier REVIEWED version of a place current again (roll back / forward). A new version is published with start_worlds_publish.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, versionId: { type: 'string', format: 'uuid', description: 'An earlier reviewed version (list_worlds_versions).' } }, required: ['experienceId', 'placeId', 'versionId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, versionId } = args as { experienceId: string; placeId: string; versionId: string };
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/places/${encodeURIComponent(placeId)}/versions/${encodeURIComponent(versionId)}/publish`, {});
    },
  },
  {
    name: 'list_worlds_servers',
    operation: 'listWorldExperienceServers',
    description: 'Live servers of an experience: place, version, region, players, tick time and health.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/servers`, {});
    },
  },
  {
    name: 'shutdown_worlds_servers',
    operation: 'createWorldExperienceServerShutdown',
    description: 'Shut down the servers of an experience. mode soft (default) teleports every player to a fresh server on the current version of the place first (players see a short "moving you" card, never a disconnect); hard stops now. scope outdated = only servers not on a version the place serves ("migrate to latest update" after a publish); all = every server (a restart).',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        mode: { type: 'string', enum: ['soft', 'hard'], description: 'soft (default): move players to fresh servers first; hard: stop now.' },
        scope: { type: 'string', enum: ['all', 'outdated'], description: 'all (default) or outdated (only servers on an old version).' },
        placeId: { ...PLACE, description: 'Only the servers of this place.' },
        deadlineS: { type: 'integer', minimum: 5, maximum: 120, description: 'Seconds the soft move may take (default 30).' },
        reason: { type: 'string', maxLength: 200, description: 'Shown to players on their way out.' },
      },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...rest } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/servers/shutdown`, rest);
    },
  },
  {
    name: 'list_worlds_regions',
    operation: 'listWorldRegions',
    description: 'The live Crossly Carnival server regions and a probe URL each. A client GETs each probe a few times and sends the best round trips as `pings` with a join to land in the nearest region with room.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/worlds/regions`, {}),
  },
  {
    name: 'reserve_worlds_server',
    operation: 'createWorldExperienceReservedServer',
    description: 'An access code for a reserved server of a place (a match, a party, a tournament). The code is shown once; players join with it.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, label: { type: 'string', maxLength: 80, description: 'Your note for the reserved server (who it is for).' }, ttlHours: { type: 'integer', minimum: 1, maximum: 720, description: 'Hours the access code stays valid (1-720).' } }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...rest } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/reserved-servers`, rest);
    },
  },
  {
    name: 'join_worlds_experience',
    operation: 'createWorldExperienceJoin',
    description: 'Join an experience as yourself (worlds:play): returns the server URL, its subprotocol and a 60-second single-use ticket. status "starting" means a server is booting — call again after retryAfterMs.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, followUserId: { type: 'string', format: 'uuid', description: 'A friend to join.' }, reservedCode: { type: 'string', maxLength: 32, description: 'An access code for a reserved server (reserve_worlds_server).' }, pings: { type: 'object', additionalProperties: { type: 'number', minimum: 0 }, description: 'Measured round trips per region in ms (list_worlds_regions probes): the join lands in the nearest region with room.' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...rest } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/join`, rest);
    },
  },
  {
    name: 'get_worlds_prefs',
    operation: 'getWorldMePref',
    description: 'Your Crossly Carnival choices: whether games may see your Crossly wallet address.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/me/prefs', {}),
  },
  {
    name: 'set_worlds_prefs',
    operation: 'updateWorldMePref',
    description: 'Your Crossly Carnival choices: whether games may see your Crossly wallet address (off by default).',
    inputSchema: { type: 'object', properties: { shareWalletAddress: { type: 'boolean', description: 'true lets experiences see your Crossly wallet address; false (the default) keeps it private.' } }, required: ['shareWalletAddress'], additionalProperties: false },
    handler: (args) => apiPut('/v1/worlds/me/prefs', args),
  },
  {
    name: 'worlds_launcher',
    operation: 'getWorldLauncher',
    description: "The Carnival Plaza launcher: portals for Classic games, Crossly's own card games and the Commons card tables, each with players right now, your friends inside, its ranking score and where Play goes. The ring's twelve slots are friends' pick, new & rising (guaranteed test impressions) and the top, first-party capped at 25%.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/launcher', {}),
  },
  {
    name: 'worlds_classic_versions',
    operation: 'getWorldGamePackageVersion',
    description: 'Every version of one of your Classic (MML) games: draft, pending, approved, rejected, withdrawn or cancelled, which one is live, its documents and report.',
    inputSchema: { type: 'object', properties: { id: ID_ARG }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiGet(`/v1/world/games/packages/${encodeURIComponent(id)}/versions`, {});
    },
  },
  {
    name: 'worlds_classic_submit',
    operation: 'createWorldGamePackageVersionSubmit',
    description: 'Send a draft version of your Classic game (uploaded with submit_world_game_package draft: true) to review: static check, sandbox dry run, then a person. Starter seller plan or higher.',
    inputSchema: { type: 'object', properties: { id: ID_ARG, semver: SEMVER_ARG }, required: ['id', 'semver'], additionalProperties: false },
    handler: (args) => {
      const { id, semver } = args as { id: string; semver: string };
      return apiPost(`/v1/world/games/packages/${encodeURIComponent(id)}/versions/${encodeURIComponent(semver)}/submit`, {});
    },
  },
  {
    name: 'worlds_classic_publish',
    operation: 'createWorldGamePackagePublish',
    description: 'Make an approved version of your Classic game the one every placed copy runs (a rollback or a roll-forward; running copies restart on it), and list it again if it was unpublished. Starter seller plan or higher.',
    inputSchema: { type: 'object', properties: { id: ID_ARG, version: SEMVER_ARG }, required: ['id', 'version'], additionalProperties: false },
    handler: (args) => {
      const { id, version } = args as { id: string; version: string };
      return apiPost(`/v1/world/games/packages/${encodeURIComponent(id)}/publish`, { version });
    },
  },
  {
    name: 'worlds_classic_unpublish',
    operation: 'createWorldGamePackageUnpublish',
    description: 'Take your Classic game off the Game Directory and the Carnival Plaza launcher, its store off sale. Copies people already placed keep running. Needs no plan: a lapsed creator can always take a game down.',
    inputSchema: { type: 'object', properties: { id: ID_ARG }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiPost(`/v1/world/games/packages/${encodeURIComponent(id)}/unpublish`, {});
    },
  },
  {
    name: 'worlds_classic_stats',
    operation: 'getWorldGamePackageStat',
    description: 'Play stats for your Classic game: totals for the window, the daily series the launcher ranks on (uniques, sessions, playtime, first-play bounces, D1/D7/D28), its ranking score, test impressions and players right now.',
    inputSchema: { type: 'object', properties: { id: ID_ARG, days: { type: 'integer', minimum: 1, maximum: 90, description: 'Window in days (default 30).' } }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, days } = args as { id: string; days?: number };
      return apiGet(`/v1/world/games/packages/${encodeURIComponent(id)}/stats`, days ? { days } : {});
    },
  },
];
