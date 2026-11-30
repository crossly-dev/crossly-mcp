import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Carnival Studio Assistant (docs/creator/04 §10): ask it to explain an
 * error, write or change scripts, or build objects; it returns an explanation
 * and a PROPOSED path-based change set, checked against your role and linted.
 * Nothing changes until apply_worlds_assistant_changes — show the user the
 * proposal and apply only what they accept. It never publishes, prices or
 * touches live data. Asks on Crossly's key count against the plan
 * (get_worlds_assistant_status).
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const PLACE = { type: 'string', format: 'uuid', description: 'The place.' } as const;

export const worldsAssistantTools: ToolDef[] = [
  {
    name: 'get_worlds_assistant_status',
    operation: 'getWorldAssistantStatus',
    description: "Studio Assistant status: whether Crossly's model key is configured, whether you have your own AI key, and the plan allowance (asks left today, budget left this month).",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/worlds/assistant/status`, {}),
  },
  {
    name: 'ask_worlds_assistant',
    operation: 'createWorldExperiencePlaceAssistant',
    description: 'Ask the Studio Assistant about a place. mode explain (an error or script), edit (change scripts) or build (insert/arrange objects). Returns { explanation, changes, checked (issues, lint, diffs per change), applicable }. Nothing is applied.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        placeId: PLACE,
        mode: { type: 'string', enum: ['explain', 'edit', 'build'], description: 'explain, edit or build (default edit).' },
        question: { type: 'string', description: 'What you want, in plain words.' },
        scriptPath: { type: 'string', description: 'Dotted path of the script in focus, e.g. ServerScripts.Main.' },
        error: { type: 'string', description: 'An Output line or Problem to explain.' },
        selection: { type: 'array', items: { type: 'string' }, description: 'Paths of selected instances.' },
        useOwnKey: { type: 'boolean', description: "Use your own AI key (Settings → AI) instead of Crossly's." },
      },
      required: ['experienceId', 'placeId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, placeId, ...body } = args as { experienceId: string; placeId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/assistant`, body);
    },
  },
  {
    name: 'apply_worlds_assistant_changes',
    operation: 'createWorldExperiencePlaceAssistantApply',
    description: 'Apply Studio Assistant changes the user accepted (the `changes` items from ask_worlds_assistant, unmodified). Re-checked against the place now; lands as one co-editing batch in the activity log (revertible). Confirm with the user first.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        placeId: PLACE,
        changes: { type: 'array', items: { type: 'object' }, description: 'Accepted changes: { kind: script|insert|ops, … } as the Assistant returned them.' },
        batch: { type: 'string', description: 'An id that makes a retry safe (a repeat is answered, not re-applied).' },
      },
      required: ['experienceId', 'placeId', 'changes'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, placeId, changes, batch } = args as { experienceId: string; placeId: string; changes: unknown[]; batch?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/assistant/apply`, { changes, ...(batch ? { batch } : {}) });
    },
  },
];
