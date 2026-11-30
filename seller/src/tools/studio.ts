import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The Studio MCP set (docs/creator/04 §11, Roblox Studio MCP parity): build a
 * Crossly Carnival game end to end — read the place, edit it, script it, check
 * it, playtest it on a real server, read its Output and analytics, prepare the
 * publish.
 *
 * The place is the live Team Create session: people with it open in Carnival
 * Studio watch every change land, and each write is one entry in the activity
 * history attributed to "Agent via MCP" — one undo step (studio_undo).
 * Instances are addressed by dotted path ("Workspace.Lobby.Door").
 *
 * Guardrails: edits never change script source (studio_write_script →
 * studio_commit_script), shop-object listing bindings or experience settings;
 * studio_publish only PREPARES — the person submits; the money review is theirs.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience (game) id.' } as const;
const PLACE = { type: 'string', format: 'uuid', description: 'The place id within the experience.' } as const;
const PATH = { type: 'string', description: 'Dotted instance path, service first: "Workspace.Lobby.Door", "ServerScripts.Main".' } as const;
const BATCH = { type: 'string', description: 'Any id that makes a retry safe: a repeat with the same batch is answered, never applied twice.' } as const;
const NOTE = { type: 'string', description: 'A few words for the activity history, e.g. "build the lobby".' } as const;
const PROPS = { type: 'object', description: 'Property → value in place-file JSON: Vector3 [x,y,z], CFrame [x,y,z] or {position,rotation(deg)}, Color3 "#RRGGBB", UDim2 [xs,xo,ys,yo], enums as strings, null resets to default. studio_get_classes lists every property.' } as const;
const ATTRS = { type: 'object', description: 'Custom attributes (string, number, boolean, Vector3, Color3) to set; null removes one.' } as const;
const TAGS = { type: 'array', items: { type: 'string' }, description: 'The full tag list (replaces the current tags).' } as const;
const NODE = {
  type: 'object',
  description: 'A node: { class, name?, props?, attributes?, tags?, children?: [node] }.',
  properties: {
    class: { type: 'string', description: 'An insertable class (studio_get_classes).' },
    name: { type: 'string', description: 'Instance name (1-100 characters); defaults to the class.' },
    props: PROPS,
    attributes: ATTRS,
    tags: TAGS,
    children: { type: 'array', items: { type: 'object' }, description: 'Child nodes of the same shape.' },
  },
} as const;
const EDIT = {
  type: 'object',
  description: 'One step: { op: "set", path, props?, attributes?, tags?, name? } | { op: "insert", parentPath, class, name?, props?, attributes?, tags?, children? } | { op: "move", path, parentPath, afterPath? } | { op: "delete", path }.',
  properties: {
    op: { type: 'string', enum: ['set', 'insert', 'move', 'delete'], description: 'What the step does.' },
    path: PATH,
    parentPath: { type: 'string', description: 'insert/move: the new parent\'s dotted path.' },
    afterPath: { type: 'string', description: 'move: put it right after this sibling (omit for last).' },
    class: { type: 'string', description: 'insert: the class to create.' },
    name: { type: 'string', description: 'insert: the new name; set: rename to this.' },
    props: PROPS,
    attributes: ATTRS,
    tags: TAGS,
    children: { type: 'array', items: { type: 'object' }, description: 'insert: child nodes created with it.' },
  },
  required: ['op'],
} as const;

type Args = Record<string, unknown> & { experienceId: string; placeId: string };
const pick = (a: Record<string, unknown>, keys: string[]): Record<string, unknown> =>
  Object.fromEntries(keys.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
const edits = (experienceId: string, placeId: string, steps: unknown[], a: Record<string, unknown>) =>
  apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/edits`, { edits: steps, ...pick(a, ['batch', 'note']) });
const placeSchema = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object' as const,
  properties: { experienceId: EXP, placeId: PLACE, ...properties },
  required: ['experienceId', 'placeId', ...required],
  additionalProperties: false,
});

export const studioTools: ToolDef[] = [
  {
    name: 'studio_get_classes',
    operation: 'getWorldStudioClass',
    description: 'The engine\'s class table. Without name: every insertable class, the services and how each value type is written. With name: that class\'s properties (inherited ones too) with type, default, allowed enum values and the exact JSON encoding. Read this before inserting or setting properties.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'A class name, e.g. "Part", "SpawnLocation", "TextLabel".' } }, additionalProperties: false },
    handler: (args) => apiGet(`/v1/worlds/studio/classes`, pick(args, ['name'])),
  },
  {
    name: 'studio_get_tree',
    operation: 'getWorldExperiencePlaceStudioTree',
    description: 'Read the place\'s instance tree as the live session holds it (what every open Studio shows): paths, classes, names, script sizes, how many children each level hides.',
    inputSchema: placeSchema({ path: { ...PATH, description: 'Start here (default: every service).' }, depth: { type: 'integer', minimum: 0, maximum: 12, description: 'Levels below the start to list (default 3).' } }),
    handler: (args) => {
      const { experienceId, placeId, ...q } = args as Args;
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/tree`, q);
    },
  },
  {
    name: 'studio_get_properties',
    operation: 'getWorldExperiencePlaceStudioInstance',
    description: 'One instance in full: class, properties (place-file JSON), attributes, tags, parent and children. Script source is read with studio_read_script.',
    inputSchema: placeSchema({ path: PATH }, ['path']),
    handler: (args) => {
      const { experienceId, placeId, path } = args as Args & { path: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/instance`, { path });
    },
  },
  {
    name: 'studio_find',
    operation: 'getWorldExperiencePlaceStudioFind',
    description: 'Find instances anywhere in the place by name (contains, case-insensitive), exact class and/or tag. Returns their paths.',
    inputSchema: placeSchema({
      name: { type: 'string', description: 'Part of the instance name.' },
      class: { type: 'string', description: 'Exact class, e.g. "SpawnLocation".' },
      tag: { type: 'string', description: 'A tag the instance carries.' },
      limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Most results (default 100).' },
    }),
    handler: (args) => {
      const { experienceId, placeId, ...q } = args as Args;
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/find`, q);
    },
  },
  {
    name: 'studio_screenshot',
    operation: 'getWorldExperiencePlaceStudioSnapshot',
    description: 'Look at the place: an SVG plan (top: X right, Z down) or front view (X right, Y up) of every part under a path, coloured as built, spawns marked, unanchored parts that will fall outlined red; plus bounds and those lists.',
    inputSchema: placeSchema({
      path: { ...PATH, description: 'Draw the parts under this (default Workspace).' },
      view: { type: 'string', enum: ['top', 'front'], description: 'top (plan) or front (elevation); default top.' },
      labels: { type: 'boolean', description: 'Write names on large parts (default true).' },
    }),
    handler: (args) => {
      const { experienceId, placeId, labels, ...q } = args as Args & { labels?: boolean };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/snapshot`, { ...q, ...(labels !== undefined ? { labels: String(labels) } : {}) });
    },
  },
  {
    name: 'studio_edit',
    operation: 'createWorldExperiencePlaceStudioEdit',
    description: 'Apply up to 100 steps (set / insert / move / delete) as ONE batch: all apply or none do (every problem is returned, numbered by step). Lands live in every open Studio; one activity entry, one undo step (studio_undo with the returned activityId). Paths inserted earlier in the batch can be used by later steps.',
    inputSchema: placeSchema({ edits: { type: 'array', items: EDIT, minItems: 1, maxItems: 100, description: 'The steps, in order.' }, batch: BATCH, note: NOTE }, ['edits']),
    handler: (args) => {
      const { experienceId, placeId, edits: steps, ...rest } = args as Args & { edits: unknown[] };
      return edits(experienceId, placeId, steps, rest);
    },
  },
  {
    name: 'studio_set_properties',
    operation: 'createWorldExperiencePlaceStudioEdit',
    description: 'Set properties, attributes, tags and/or the name of one instance (one undo step). Values are checked against the class table first.',
    inputSchema: placeSchema({ path: PATH, props: PROPS, attributes: ATTRS, tags: TAGS, name: { type: 'string', description: 'Rename the instance to this.' }, batch: BATCH, note: NOTE }, ['path']),
    handler: (args) => {
      const { experienceId, placeId, ...a } = args as Args;
      return edits(experienceId, placeId, [{ op: 'set', ...pick(a, ['path', 'props', 'attributes', 'tags', 'name']) }], a);
    },
  },
  {
    name: 'studio_insert',
    operation: 'createWorldExperiencePlaceStudioEdit',
    description: 'Create an instance (with optional children) under a parent path. Scripts may be created with their Source here; later changes to source go through studio_write_script.',
    inputSchema: placeSchema({
      parentPath: { type: 'string', description: 'Where to put it, e.g. "Workspace" or "Workspace.Lobby".' },
      class: { type: 'string', description: 'An insertable class (studio_get_classes).' },
      name: { type: 'string', description: 'Instance name; defaults to the class.' },
      props: PROPS, attributes: ATTRS, tags: TAGS,
      children: { type: 'array', items: NODE, description: 'Child nodes to create with it.' },
      batch: BATCH, note: NOTE,
    }, ['parentPath', 'class']),
    handler: (args) => {
      const { experienceId, placeId, ...a } = args as Args;
      return edits(experienceId, placeId, [{ op: 'insert', ...pick(a, ['parentPath', 'class', 'name', 'props', 'attributes', 'tags', 'children']) }], a);
    },
  },
  {
    name: 'studio_move',
    operation: 'createWorldExperiencePlaceStudioEdit',
    description: 'Move (reparent) an instance under a new parent, optionally right after a sibling.',
    inputSchema: placeSchema({ path: PATH, parentPath: { type: 'string', description: 'The new parent\'s path.' }, afterPath: { type: 'string', description: 'Place it right after this sibling (omit for last).' }, batch: BATCH, note: NOTE }, ['path', 'parentPath']),
    handler: (args) => {
      const { experienceId, placeId, ...a } = args as Args;
      return edits(experienceId, placeId, [{ op: 'move', ...pick(a, ['path', 'parentPath', 'afterPath']) }], a);
    },
  },
  {
    name: 'studio_delete',
    operation: 'createWorldExperiencePlaceStudioEdit',
    description: 'Delete an instance and everything under it (one undo step: studio_undo brings it back).',
    inputSchema: placeSchema({ path: PATH, batch: BATCH, note: NOTE }, ['path']),
    handler: (args) => {
      const { experienceId, placeId, ...a } = args as Args;
      return edits(experienceId, placeId, [{ op: 'delete', path: a.path }], a);
    },
  },
  {
    name: 'studio_undo',
    operation: 'createWorldExperienceActivityRevert',
    description: 'Undo one change by its activityId (from studio_edit and friends, or list_worlds_activity): its inverse is applied as a new edit; anything others changed since is left alone.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, activityId: { type: 'string', format: 'uuid', description: 'The activity entry to undo.' } }, required: ['experienceId', 'activityId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, activityId } = args as { experienceId: string; activityId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/activity/${activityId}/revert`, {});
    },
  },
  {
    name: 'studio_read_script',
    operation: 'getWorldExperiencePlaceStudioScript',
    description: 'A script\'s current source, your draft of it (with whether someone committed since you started) and the lint (publish-blocking rules) of each.',
    inputSchema: placeSchema({ path: { ...PATH, description: 'The script, e.g. "ServerScripts.Main".' } }, ['path']),
    handler: (args) => {
      const { experienceId, placeId, path } = args as Args & { path: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/script`, { path });
    },
  },
  {
    name: 'studio_write_script',
    operation: 'updateWorldExperiencePlaceStudioScript',
    description: 'Save your draft of a script (like a collaborator typing in Studio: the place does not change yet). Returns the lint and a line diff from the current source. Commit it with studio_commit_script.',
    inputSchema: placeSchema({ path: { ...PATH, description: 'The script, e.g. "ServerScripts.Main".' }, source: { type: 'string', description: 'The full new source (TypeScript against @crossly/worlds; header // @crossly-context server|client|shared).' } }, ['path', 'source']),
    handler: (args) => {
      const { experienceId, placeId, path, source } = args as Args & { path: string; source: string };
      return apiPut(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/script`, { path, source });
    },
  },
  {
    name: 'studio_commit_script',
    operation: 'createWorldExperiencePlaceStudioScriptCommit',
    description: 'Commit your draft into the place with a three-way merge (collaborators\' edits since are kept). A 409 merge_conflict returns the merged text with conflict blocks and theirs: resolve, then commit again with source = resolved and baseSource = theirs.',
    inputSchema: placeSchema({
      path: { ...PATH, description: 'The script.' },
      source: { type: 'string', description: 'Commit this text instead of the saved draft (e.g. a resolved conflict).' },
      baseSource: { type: 'string', description: 'The script text your source was made from (after a conflict: the `theirs` it returned).' },
    }, ['path']),
    handler: (args) => {
      const { experienceId, placeId, ...body } = args as Args;
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/script/commit`, body);
    },
  },
  {
    name: 'studio_discard_script',
    operation: 'deleteWorldExperiencePlaceStudioScript',
    description: 'Throw away your draft of a script.',
    inputSchema: placeSchema({ path: { ...PATH, description: 'The script.' } }, ['path']),
    handler: (args) => {
      const { experienceId, placeId, path } = args as Args & { path: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/script`, undefined, { path });
    },
  },
  {
    name: 'studio_problems',
    operation: 'getWorldExperiencePlaceStudioProblem',
    description: 'Publish blockers and warnings for the place as it is right now: script lint, per-device budgets, settings, shop listings, Toolbox licences. publishable = no errors.',
    inputSchema: placeSchema({}),
    handler: (args) => {
      const { experienceId, placeId } = args as Args;
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/problems`, {});
    },
  },
  {
    name: 'studio_playtest',
    operation: 'createWorldExperiencePlaceStudioPlaytest',
    description: 'Cloud test: freeze the live session as a private test version and start a real fleet server for it (never public, owner + testers only). Returns the join (ready with a ticket, or starting) and outputCursor for studio_output.',
    inputSchema: placeSchema({}),
    handler: (args) => {
      const { experienceId, placeId } = args as Args;
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/playtest`, {});
    },
  },
  {
    name: 'studio_stop',
    operation: 'createWorldExperiencePlaceStudioPlaytestStop',
    description: 'Stop this place\'s cloud-test servers now.',
    inputSchema: placeSchema({}),
    handler: (args) => {
      const { experienceId, placeId } = args as Args;
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/playtest/stop`, {});
    },
  },
  {
    name: 'studio_output',
    operation: 'getWorldExperiencePlaceStudioOutput',
    description: 'Server Output (print, warnings, script errors, engine lines) after a cursor, oldest first. Poll with since = the cursor it returns. Cloud tests keep every line; scope "all" adds live servers\' errors. Kept 24 hours.',
    inputSchema: placeSchema({
      since: { type: 'integer', minimum: 0, description: 'Lines after this cursor (studio_playtest\'s outputCursor, or the previous cursor).' },
      serverId: { type: 'string', description: 'Only this server.' },
      level: { type: 'string', enum: ['info', 'warn', 'error'], description: 'warn = warnings and errors; error = errors only.' },
      scope: { type: 'string', enum: ['test', 'all'], description: 'test (cloud tests, default) or all (also live servers\' errors).' },
      limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Most lines (default 200).' },
    }),
    handler: (args) => {
      const { experienceId, placeId, ...q } = args as Args;
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/output`, q);
    },
  },
  {
    name: 'studio_toolbox_search',
    operation: 'listToolboxAssets',
    description: 'Search the Toolbox (models, scripts, sounds, images, packages) for assets to insert with studio_insert_asset.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search words.' },
        kind: { type: 'string', enum: ['model', 'script', 'sound', 'image', 'package'], description: 'Only this kind.' },
        price: { type: 'string', enum: ['free', 'paid', 'all'], description: 'Which assets by price: free, paid or all (default all). A filter, not an amount in dollars or cents.' },
        sort: { type: 'string', enum: ['popular', 'new', 'price'], description: 'Order (default popular).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Most results.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/toolbox/assets`, args),
  },
  {
    name: 'studio_insert_asset',
    operation: 'createWorldExperiencePlaceStudioInsertAsset',
    description: 'Insert a Toolbox asset into the place under a path (default Workspace; ServerScripts for script assets). A paid asset needs the experience owner\'s licence — buying is the person\'s decision (buy_toolbox_asset gives them a checkout).',
    inputSchema: placeSchema({ assetId: { type: 'string', format: 'uuid', description: 'The asset (from studio_toolbox_search).' }, parentPath: { type: 'string', description: 'Where to put it.' } }, ['assetId']),
    handler: (args) => {
      const { experienceId, placeId, ...body } = args as Args;
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/insert-asset`, body);
    },
  },
  {
    name: 'studio_analytics',
    operation: 'getWorldExperienceAnalytic',
    description: 'Read an analytics report for the game: overview, engagement, retention, monetization, funnels, economy, performance (incl. script errors), custom events or server costs.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        report: { type: 'string', enum: ['overview', 'engagement', 'retention', 'monetization', 'funnels', 'economy', 'performance', 'custom', 'costs'], description: 'Which report.' },
        from: { type: 'string', description: 'First day, YYYY-MM-DD (default: 28 days ago).' },
        to: { type: 'string', description: 'Last day, YYYY-MM-DD (default: today).' },
        segment: { type: 'string', description: 'retention: a segment (e.g. device or country value).' },
        funnel: { type: 'string', description: 'funnels: the funnel name.' },
      },
      required: ['experienceId', 'report'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, report, ...q } = args as { experienceId: string; report: string } & Record<string, unknown>;
      return apiGet(`/v1/worlds/experiences/${experienceId}/analytics/${report}`, q);
    },
  },
  {
    name: 'studio_publish',
    operation: 'createWorldExperiencePlaceStudioPublish',
    description: 'Prepare a publish of the place as it is now: runs the checks, freezes a version and fills details, rating answers and access. It never submits and never acknowledges the money review: show the person the result; they submit in Carnival Studio (studioUrl), or submit_worlds_publish with their explicit go-ahead.',
    inputSchema: placeSchema({
      notes: { type: 'string', description: 'Version notes.' },
      details: {
        type: 'object',
        description: 'Store-page details.',
        properties: {
          name: { type: 'string', description: 'Game name (≤ 80).' },
          description: { type: 'string', description: 'Description (≤ 4000).' },
          genre: { type: 'string', description: 'Genre.' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Up to 5 tags.' },
          maxPlayers: { type: 'integer', description: 'Players per server (1-50).' },
          devices: { type: 'array', items: { type: 'string' }, description: 'Supported devices: phone, tablet, desktop, console/vr.' },
        },
      },
      ratingAnswers: { type: 'object', description: 'Answers to the rating questionnaire (get_worlds_rating_questionnaire lists the questions).' },
      access: { type: 'string', enum: ['private', 'friends', 'unlisted', 'public'], description: 'Who can join once it is live.' },
    }),
    handler: (args) => {
      const { experienceId, placeId, ...body } = args as Args;
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/studio/publish`, body);
    },
  },
];
