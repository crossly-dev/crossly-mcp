import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival Team Create (docs/creator/04 §8): collaborators and their
 * roles, invitations, the activity history with revert, revenue splits, and
 * live co-editing of a place — the shared session, ordered operations, saving
 * into the draft, and per-person script drafts committed with a three-way
 * merge. Every write is checked against the caller's role on the experience:
 *
 *   Owner     everything, including payout splits
 *   Admin     everything except splits; manages collaborators below admin
 *   Editor    instances + scripts, playtest, analytics (cannot publish)
 *   Scripter  scripts, live data (read), playtest, analytics
 *   Builder   instances (not scripts), playtest, analytics
 *   Tester    plays drafts and cloud tests (any account)
 *   Analyst   analytics (any account)
 *
 * Live editors use wss /api/v1/realtime/studio/:placeId (subprotocol
 * crossly-realtime.studio.v1); these tools are the REST side of the same
 * session, and their edits appear in every open Studio.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const PLACE = { type: 'string', format: 'uuid', description: 'The place being co-edited.' } as const;
const USER = { type: 'string', format: 'uuid', description: 'The collaborator\'s Crossly user id (from show_worlds_team).' } as const;
const NODE = { type: 'string', maxLength: 80, description: 'The script node id in the shared session (get_worlds_collab_session doc.nodes).' } as const;
const ROLE = {
  type: 'string',
  enum: ['admin', 'editor', 'scripter', 'builder', 'tester', 'analyst'],
  description: 'admin: everything but payout splits; editor: instances and scripts, no publishing; scripter: scripts and live-data reads; builder: instances only; tester: play drafts and cloud tests; analyst: read analytics. Only the owner may grant or change admin.',
} as const;
const OP = {
  type: 'object',
  description:
    'One operation: {t:"insert",parent,after,node:{id,class,name?,props?,attributes?,tags?,children?}} | {t:"delete",id} | {t:"move",id,parent,after} | ' +
    '{t:"prop",id,key,value?} | {t:"attr",id,key,value?} | {t:"name",id,name} | {t:"tags",id,tags} | {t:"world",key:"name"|"maxPlayers"|"tickRate",value?}. ' +
    '`after` is the sibling id to place after (null = first). Omitting value removes the prop/attribute. New node ids must be unique (e.g. a random string). ' +
    'Script Source/ClientSource cannot be set by an op: use save_worlds_script_draft + commit_worlds_script.',
} as const;

export const worldsTeamTools: ToolDef[] = [
  // ── Collaborators ─────────────────────────────────────────────────
  {
    name: 'show_worlds_team',
    operation: 'getWorldExperienceTeam',
    description: 'The owner and collaborators of an experience (invited and active) with roles, your own role and permissions, and how many collaborators the owner\'s plan allows.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/team`, {});
    },
  },
  {
    name: 'invite_worlds_collaborator',
    operation: 'createWorldExperienceCollaborator',
    description: 'Invite someone to an experience by their Crossly handle with a role (owner or admin only). They accept from their own account. Authoring roles need their own Starter plan or higher to edit.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, handle: { type: 'string', maxLength: 60, description: 'Their Crossly handle (with or without the @).' }, role: ROLE }, required: ['experienceId', 'handle', 'role'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, handle, role } = args as { experienceId: string; handle: string; role: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/collaborators`, { handle, role });
    },
  },
  {
    name: 'set_worlds_collaborator_role',
    operation: 'updateWorldExperienceCollaborator',
    description: 'Change a collaborator\'s role (owner or admin; only the owner can make or change an admin).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, userId: USER, role: ROLE }, required: ['experienceId', 'userId', 'role'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, userId, role } = args as { experienceId: string; userId: string; role: string };
      return apiPatch(`/v1/worlds/experiences/${experienceId}/collaborators/${userId}`, { role });
    },
  },
  {
    name: 'remove_worlds_collaborator',
    operation: 'deleteWorldExperienceCollaborator',
    description: 'Remove a collaborator, or pass your own user id to leave the experience. Confirm with the user first.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, userId: USER }, required: ['experienceId', 'userId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, userId } = args as { experienceId: string; userId: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/collaborators/${userId}`);
    },
  },
  {
    name: 'list_worlds_collaborations',
    operation: 'listWorldCollaborations',
    description: 'Experiences you collaborate on and invitations waiting for you (status invited), with your role and who invited you.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/collaborations', {}),
  },
  {
    name: 'accept_worlds_invite',
    operation: 'createWorldCollaborationAccept',
    description: 'Accept an invitation to collaborate on an experience.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiPost(`/v1/worlds/collaborations/${experienceId}/accept`, {});
    },
  },
  {
    name: 'decline_worlds_invite',
    operation: 'createWorldCollaborationDecline',
    description: 'Decline an invitation to collaborate on an experience.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiPost(`/v1/worlds/collaborations/${experienceId}/decline`, {});
    },
  },
  // ── Activity ──────────────────────────────────────────────────────
  {
    name: 'list_worlds_activity',
    operation: 'listWorldExperienceActivity',
    description: 'Who changed what in an experience, newest first: instance edits (with revertible ones marked), script commits, collaborator and split changes, publishes.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        placeId: { type: 'string', format: 'uuid', description: 'Only changes to this place.' },
        cursor: { type: 'string', maxLength: 200, description: 'pagination.nextCursor from the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Entries per page (1-100).' },
      },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...query } = args as { experienceId: string; placeId?: string; cursor?: string; limit?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/activity`, query);
    },
  },
  {
    name: 'revert_worlds_activity',
    operation: 'createWorldExperienceActivityRevert',
    description: 'Revert an instance-level change from the activity history: its inverse is applied as a new change (parts that no longer apply, e.g. on since-deleted objects, are reported as rejected).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, activityId: { type: 'string', format: 'uuid', description: 'The activity entry (list_worlds_activity, revertible: true).' } }, required: ['experienceId', 'activityId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, activityId } = args as { experienceId: string; activityId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/activity/${activityId}/revert`, {});
    },
  },
  // ── Revenue splits ────────────────────────────────────────────────
  {
    name: 'get_worlds_splits',
    operation: 'getWorldExperienceSplit',
    description: 'How the creator share of this experience\'s sales is split between people: the split in force, one scheduled for next period, and earlier versions.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/splits`, {});
    },
  },
  {
    name: 'set_worlds_splits',
    operation: 'updateWorldExperienceSplit',
    description:
      'Owner only. Split the creator share (70% of net) of every sale between the owner and active collaborators. It divides that share between people and never changes the 70% total or Crossly\'s side. ' +
      'Takes effect at the start of next month; everyone in the split is notified, and each person is paid through their own payout account. Confirm the numbers with the user first.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        shares: {
          type: 'array',
          maxItems: 20,
          description: 'Each person and their share in basis points (100 bps = 1 percent); the shares must total exactly 10000 bps (100 percent).',
          items: {
            type: 'object',
            properties: {
              userId: { type: 'string', format: 'uuid', description: 'The owner or an active collaborator.' },
              bps: { type: 'integer', minimum: 1, maximum: 10000, description: 'Their share of the creator share, in basis points (100 = 1 percent).' },
            },
            required: ['userId', 'bps'],
          },
        },
      },
      required: ['experienceId', 'shares'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, shares } = args as { experienceId: string; shares: Array<{ userId: string; bps: number }> };
      return apiPut(`/v1/worlds/experiences/${experienceId}/splits`, { shares });
    },
  },
  // ── Co-editing a place ────────────────────────────────────────────
  {
    name: 'get_worlds_collab_session',
    operation: 'getWorldExperiencePlaceCollab',
    description: 'The live co-editing session of a place: the document (flat node map with the ids every editor shares), its op sequence (seq) and epoch, the draft revision it last saved, and your role.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab`, {});
    },
  },
  {
    name: 'list_worlds_collab_ops',
    operation: 'getWorldExperiencePlaceCollabOp',
    description: 'Ops other editors made after a seq, in order. A 409 resync means they were pruned: read get_worlds_collab_session again.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, since: { type: 'integer', minimum: 0, description: 'The last seq you have applied.' } }, required: ['experienceId', 'placeId', 'since'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, since } = args as { experienceId: string; placeId: string; since: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab/ops`, { since });
    },
  },
  {
    name: 'send_worlds_collab_ops',
    operation: 'createWorldExperiencePlaceCollabOp',
    description:
      'Edit a place alongside everyone else: send ordered operations. The server orders them after other editors\' ops; a property is last-writer-wins per field, an op on something deleted meanwhile is rejected, and the answer lists which applied. ' +
      'Your role decides what you may touch (scripts need edit_scripts, other objects edit_instances). Changes reach the place draft on save_worlds_collab or automatically within seconds.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        placeId: PLACE,
        baseSeq: { type: 'integer', minimum: 0, description: 'The seq your view of the document was at.' },
        ops: { type: 'array', minItems: 1, maxItems: 500, items: OP, description: 'Operations applied in order.' },
        batch: { type: 'string', maxLength: 120, description: 'Your id for this batch (echoed back; retries with the same id are not applied twice).' },
      },
      required: ['experienceId', 'placeId', 'baseSeq', 'ops'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, placeId, ...body } = args as { experienceId: string; placeId: string; baseSeq: number; ops: unknown[]; batch?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab/ops`, body);
    },
  },
  {
    name: 'save_worlds_collab',
    operation: 'createWorldExperiencePlaceCollabSave',
    description: 'Save the co-editing session into the place draft now (publishing and cloud tests start from the saved draft).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab/save`, {});
    },
  },
  {
    name: 'list_worlds_script_drafts',
    operation: 'listWorldExperiencePlaceCollabScripts',
    description: 'Your own drafts of scripts in a place, each with the source it started from, your text, the script as it is now, and stale: true when someone committed since.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab/scripts`, {});
    },
  },
  {
    name: 'save_worlds_script_draft',
    operation: 'updateWorldExperiencePlaceCollabScript',
    description: 'Save your draft of a script (only you see it until you commit). The first save starts the draft from the script\'s current source.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, nodeId: NODE, source: { type: 'string', maxLength: 262144, description: 'The full script text of your draft.' } }, required: ['experienceId', 'placeId', 'nodeId', 'source'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, nodeId, source } = args as { experienceId: string; placeId: string; nodeId: string; source: string };
      return apiPut(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab/scripts/${nodeId}`, { source });
    },
  },
  {
    name: 'commit_worlds_script',
    operation: 'createWorldExperiencePlaceCollabScriptCommit',
    description:
      'Commit your script draft into the place. If someone changed the script since your draft started it is three-way merged; a conflict answers 409 with details.merged (conflict markers <<<<<<< yours / ======= / >>>>>>> theirs), details.conflicts and details.theirs. ' +
      'Resolve, then commit again with source = the resolved text and baseSource = details.theirs.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        placeId: PLACE,
        nodeId: NODE,
        source: { type: 'string', maxLength: 262144, description: 'Text to commit (default: your saved draft).' },
        baseSource: { type: 'string', maxLength: 262144, description: 'The source your text was based on (default: the draft\'s base). After resolving a conflict pass details.theirs.' },
      },
      required: ['experienceId', 'placeId', 'nodeId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, placeId, nodeId, ...body } = args as { experienceId: string; placeId: string; nodeId: string; source?: string; baseSource?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab/scripts/${nodeId}/commit`, body);
    },
  },
  {
    name: 'discard_worlds_script_draft',
    operation: 'deleteWorldExperiencePlaceCollabScript',
    description: 'Throw away your draft of a script (the script itself is unchanged).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, nodeId: NODE }, required: ['experienceId', 'placeId', 'nodeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, nodeId } = args as { experienceId: string; placeId: string; nodeId: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/places/${placeId}/collab/scripts/${nodeId}`);
    },
  },
];
