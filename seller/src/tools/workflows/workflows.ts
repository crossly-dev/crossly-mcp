import { z } from 'zod';

import { apiDelete, apiGet, apiPost, apiPut } from '../../api.js';
import type { ToolDef } from '../types.js';
import {
  compact,
  GRAPH_PROP,
  IDEMPOTENCY_PROP,
  idempotencyKey,
  parseArgs,
  uuid,
  WORKFLOW_ID_PROP,
  WorkflowGraphArg,
} from './_args.js';

/**
 * Workflow CRUD — the graph-shaped automations that replaced rules and chains (docs/WORKFLOWS.md). A workflow is
 * trigger node(s) → nodes → … connected by edges between ports. Build one from get_workflow_catalog (or start from
 * a template), save it, check it with validate_workflow, try it with test_workflow (mode "dry" changes nothing),
 * then activate_workflow.
 */

const enc = encodeURIComponent;
const name = z.string().trim().min(1).max(200);
const tags = z.array(z.string().trim().min(1).max(50)).max(30);

const ListArgs = z.object({
  active: z.boolean().optional(),
  tag: z.string().min(1).max(50).optional(),
  trigger: z.string().min(1).max(120).optional(),
  triggerFamily: z.enum(['inbox']).optional(),
  q: z.string().min(1).max(200).optional(),
  legacyRef: z.string().trim().min(1).max(120).optional(),
});
const IdArgs = z.object({ id: uuid });
const IdKeyArgs = z.object({ id: uuid, idempotencyKey });
const CreateArgs = z.object({
  name,
  description: z.string().max(5000).nullable().optional(),
  tags: tags.optional(),
  graph: WorkflowGraphArg.optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  idempotencyKey,
});
const UpdateArgs = z.object({
  id: uuid,
  version: z.number().int().min(1),
  name: name.optional(),
  description: z.string().max(5000).nullable().optional(),
  tags: tags.optional(),
  graph: WorkflowGraphArg.optional(),
  idempotencyKey,
});
const ValidateArgs = z.object({ graph: WorkflowGraphArg });
const DraftArgs = z.object({
  prompt: z.string().trim().min(8).max(2000),
  timezone: z.string().trim().min(1).max(64).optional(),
  idempotencyKey,
});

export const workflowCrud: ToolDef[] = [
  {
    name: 'list_workflows',
    operation: 'listWorkflows',
    description:
      "List the seller's workflows (automations), newest change first: name, active flag, version, trigger types, " +
      'node types in order, last run status and a 7-day run sparkline. No graphs — get_workflow returns one.',
    inputSchema: {
      type: 'object',
      properties: {
        active: { type: 'boolean', description: 'true = only active workflows, false = only paused ones. Omit for all.' },
        tag: { type: 'string', description: 'Only workflows carrying this tag.' },
        trigger: { type: 'string', description: 'Only workflows started by this trigger node type, e.g. "on.listing.sold".' },
        triggerFamily: {
          type: 'string',
          enum: ['inbox'],
          description: 'Only workflows started by any trigger of this group: "inbox" = a buyer message or offer (the inbox auto-replies).',
        },
        q: { type: 'string', description: 'Name contains this text (case-insensitive).' },
        legacyRef: {
          type: 'string',
          description:
            'The workflow an old automation became: "rule:<id>", "chain:<id>" or "sale_event:<id>" (the old ' +
            'automation rule, workflow chain or sales event id).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const a = parseArgs(ListArgs, args);
      return apiGet('/v1/workflows', compact({ ...a, active: a.active === undefined ? undefined : String(a.active) }));
    },
  },
  {
    name: 'get_workflow',
    description:
      'Get one workflow with its full graph (nodes, edges, settings) and its current `version`, which update_workflow ' +
      'needs back.',
    inputSchema: { type: 'object', properties: { ...WORKFLOW_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: async (args) => {
      const { id } = parseArgs(IdArgs, args);
      return apiGet(`/v1/workflows/${enc(id)}`);
    },
  },
  {
    name: 'create_workflow',
    operation: 'createWorkflow',
    description:
      'Create a workflow (it starts PAUSED). Pass a graph built from get_workflow_catalog, or omit it for an empty ' +
      'canvas. Returns { workflow, issues }: issues are validation problems to fix before activate_workflow. To ' +
      'start from a ready-made workflow use use_workflow_template instead.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 200, description: 'Workflow name shown in the seller\'s list. 1–200 characters.' },
        description: { type: ['string', 'null'], description: 'Optional free-text description.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags (up to 30) for filtering.' },
        ...GRAPH_PROP,
        timezone: {
          type: 'string',
          description:
            'IANA time zone (e.g. "America/New_York") the schedules of the workflow run in, unless the graph ' +
            'settings name one. Use the time zone of the seller. Default UTC.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { idempotencyKey: key, ...body } = parseArgs(CreateArgs, args);
      return apiPost('/v1/workflows', compact({ from: 'blank', ...body }), key);
    },
  },
  {
    name: 'update_workflow',
    description:
      'Save changes to a workflow. `version` must be the version you last read (get_workflow): if someone saved since, ' +
      'the call fails with 409 — re-read, re-apply, retry. Only the fields you pass change; `graph` replaces the ' +
      'whole graph. Saving an ACTIVE workflow validates it (422 with issues when it would not run).',
    inputSchema: {
      type: 'object',
      properties: {
        ...WORKFLOW_ID_PROP,
        version: { type: 'integer', minimum: 1, description: 'The workflow version you read (WorkflowRecord.version).' },
        name: { type: 'string', maxLength: 200, description: 'New name.' },
        description: { type: ['string', 'null'], description: 'New description (null clears it).' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Replaces the tags.' },
        ...GRAPH_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'version'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, idempotencyKey: key, ...body } = parseArgs(UpdateArgs, args);
      return apiPut(`/v1/workflows/${enc(id)}`, compact(body), key);
    },
  },
  {
    name: 'activate_workflow',
    description:
      'Activate a workflow so its triggers fire for real. Refused (422, error.details.issues) when the graph has ' +
      'blocking issues; run validate_workflow or test_workflow first.',
    inputSchema: {
      type: 'object',
      properties: { ...WORKFLOW_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, idempotencyKey: key } = parseArgs(IdKeyArgs, args);
      return apiPost(`/v1/workflows/${enc(id)}/activate`, {}, key);
    },
  },
  {
    name: 'deactivate_workflow',
    description: 'Pause a workflow: its triggers stop firing. Runs already in progress finish.',
    inputSchema: {
      type: 'object',
      properties: { ...WORKFLOW_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, idempotencyKey: key } = parseArgs(IdKeyArgs, args);
      return apiPost(`/v1/workflows/${enc(id)}/deactivate`, {}, key);
    },
  },
  {
    name: 'delete_workflow',
    description:
      'Delete a workflow: it is archived, its triggers stop and its open runs are cancelled; run history stays ' +
      'readable. Confirm with the seller first — this cannot be undone from the API.',
    inputSchema: {
      type: 'object',
      properties: { ...WORKFLOW_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, idempotencyKey: key } = parseArgs(IdKeyArgs, args);
      return apiDelete(`/v1/workflows/${enc(id)}`, key);
    },
  },
  {
    name: 'validate_workflow',
    description:
      'Check a graph without saving it: unknown node types, missing required params, bad ports or edges, cycles, ' +
      'broken expressions. Returns { issues, blocking }; blocking=true means activation would be refused.',
    inputSchema: {
      type: 'object',
      properties: { ...GRAPH_PROP },
      required: ['graph'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { graph } = parseArgs(ValidateArgs, args);
      return apiPost('/v1/workflows/validate', { graph });
    },
  },
  {
    name: 'workflow_draft_from_prompt',
    description:
      'Draft a workflow from a plain-language description ("every Monday drop 10% on Poshmark items listed 60+ days, ' +
      'never below cost + $5") on the store AI provider (Settings › Integrations). STAGED: it saves and activates nothing. Returns ' +
      '{ name, summary, graph, steps (each with a plain explain + risk), issues, blocking, warnings, unsupported }. ' +
      'Show the steps to the seller; on their OK pass name + graph to create_workflow (it starts paused), preview with ' +
      'test_workflow mode "dry", and only then activate_workflow. Needs the automation:write scope.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          minLength: 8,
          maxLength: 2000,
          description: "What the automation should do, in the seller's words.",
        },
        timezone: {
          type: 'string',
          description: 'IANA time zone (e.g. "America/New_York") of the seller, for drafted schedules. Default UTC.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['prompt'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { idempotencyKey: key, ...body } = parseArgs(DraftArgs, args);
      return apiPost('/v1/workflows/draft-from-prompt', compact(body), key);
    },
  },
];
