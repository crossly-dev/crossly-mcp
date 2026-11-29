import { z } from 'zod';

import { apiGet, apiPost } from '../../api.js';
import type { ToolDef } from '../types.js';
import {
  compact,
  GRAPH_PROP,
  IDEMPOTENCY_PROP,
  idempotencyKey,
  oneSelection,
  parseArgs,
  RUN_ID_PROP,
  SELECTION_PROPS,
  SELECTION_REFINE,
  SelectionArgs,
  uuid,
  WORKFLOW_ID_PROP,
  WorkflowGraphArg,
  WorkflowItemArg,
} from './_args.js';

/**
 * Workflow runs. Runs are asynchronous: test_workflow / run_workflow return a runId at once; poll
 * get_workflow_run until status is succeeded, failed or cancelled (waiting = parked on a wait or an approval).
 */

const enc = encodeURIComponent;
const RUN_STATUSES = ['queued', 'running', 'waiting', 'succeeded', 'failed', 'cancelled'] as const;

const TestArgs = z.object({
  id: uuid,
  mode: z.enum(['test', 'dry']).default('dry'),
  graph: WorkflowGraphArg.optional(),
  triggerNodeId: z.string().min(1).max(64).optional(),
  startNodeId: z.string().min(1).max(64).optional(),
  stopAfterNodeId: z.string().min(1).max(64).optional(),
  triggerItems: z.array(WorkflowItemArg).max(1000).optional(),
  idempotencyKey,
});
const RunArgs = z.object({ id: uuid, ...SelectionArgs, idempotencyKey }).refine(oneSelection, SELECTION_REFINE);
const ListRunsArgs = z.object({
  workflowId: uuid.optional(),
  status: z.array(z.enum(RUN_STATUSES)).min(1).max(6).optional(),
  mode: z.enum(['live', 'test', 'dry']).optional(),
  since: z.iso.datetime({ offset: true }).optional(),
  until: z.iso.datetime({ offset: true }).optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
const GetRunArgs = z.object({ runId: uuid, nodeId: z.string().min(1).max(64).optional() });
const RunKeyArgs = z.object({ runId: uuid, idempotencyKey });

export const workflowRuns: ToolDef[] = [
  {
    name: 'test_workflow',
    description:
      'Test a workflow without activating it. mode "dry" (the default here) is a SAFE test: nodes that would change ' +
      'something (write, destructive, money) report what they would do and change nothing. mode "test" runs it for ' +
      'real. Pass `graph` to test unsaved edits. Trigger items: triggerItems if given, else pinned test data, else ' +
      'the last real trigger, else the trigger\'s sample. Returns { runId, … }; read the result with get_workflow_run.',
    inputSchema: {
      type: 'object',
      properties: {
        ...WORKFLOW_ID_PROP,
        mode: {
          type: 'string',
          enum: ['dry', 'test'],
          description: 'dry = change nothing (default); test = execute every node for real.',
        },
        ...GRAPH_PROP,
        triggerNodeId: { type: 'string', description: 'Trigger node to start from (default: on.manual, else the first).' },
        startNodeId: { type: 'string', description: 'Start the test at this node id instead of the trigger.' },
        stopAfterNodeId: { type: 'string', description: 'Stop after this node id (test one step).' },
        triggerItems: {
          type: 'array',
          items: { type: 'object' },
          description: 'Trigger items to test with, each { json: {...} } (up to 1,000).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, idempotencyKey: key, ...body } = parseArgs(TestArgs, args);
      return apiPost(`/v1/workflows/${enc(id)}/test`, compact(body), key);
    },
  },
  {
    name: 'run_workflow',
    description:
      'Run a workflow LIVE now (it really acts) on a selection: listings, orders, inventory items or raw trigger ' +
      'items — exactly one kind, up to 1,000. Works on paused workflows too; the graph must validate. Confirm ' +
      'with the seller before running workflows with destructive or money nodes. Returns { runId, itemCount }.',
    inputSchema: {
      type: 'object',
      properties: { ...WORKFLOW_ID_PROP, ...SELECTION_PROPS, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, idempotencyKey: key, ...body } = parseArgs(RunArgs, args);
      return apiPost(`/v1/workflows/${enc(id)}/run`, compact(body), key);
    },
  },
  {
    name: 'list_workflow_runs',
    description:
      'Run history, newest first, with each node\'s status and item counts. Pass workflowId for one workflow. ' +
      'Paged: { data, pagination }.',
    inputSchema: {
      type: 'object',
      properties: {
        workflowId: { type: 'string', format: 'uuid', description: 'Only runs of this workflow.' },
        status: {
          type: 'array',
          items: { type: 'string', enum: [...RUN_STATUSES] },
          description:
            'Only these statuses: queued, running, waiting (parked on a wait/approval), succeeded, failed, cancelled.',
        },
        mode: {
          type: 'string',
          enum: ['live', 'test', 'dry'],
          description: 'live = fired by a trigger or run_workflow; test = a real test run; dry = a safe test run.',
        },
        since: { type: 'string', format: 'date-time', description: 'Runs queued at or after this ISO 8601 time.' },
        until: { type: 'string', format: 'date-time', description: 'Runs queued at or before this ISO 8601 time.' },
        page: { type: 'integer', minimum: 1, description: '1-indexed page. Default 1.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Runs per page (1-100). Default 25.' },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const { workflowId, status, ...rest } = parseArgs(ListRunsArgs, args);
      const query = compact({ ...rest, status: status?.join(',') });
      return workflowId ? apiGet(`/v1/workflows/${enc(workflowId)}/runs`, query) : apiGet('/v1/workflow-runs', query);
    },
  },
  {
    name: 'get_workflow_run',
    description:
      'Get one run: status, error, the graph version it ran and every node execution (status, item counts per ' +
      'output port, timing, error). Pass nodeId to get that node\'s executions WITH their input and output items ' +
      '(first 50 items per port, truncated=true when cut).',
    inputSchema: {
      type: 'object',
      properties: {
        ...RUN_ID_PROP,
        nodeId: { type: 'string', description: 'A node id of the run\'s graph: return its executions with item data.' },
      },
      required: ['runId'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { runId, nodeId } = parseArgs(GetRunArgs, args);
      return nodeId
        ? apiGet(`/v1/workflow-runs/${enc(runId)}/nodes/${enc(nodeId)}`)
        : apiGet(`/v1/workflow-runs/${enc(runId)}`);
    },
  },
  {
    name: 'cancel_workflow_run',
    description: 'Cancel a queued, running or waiting run. Fails with 409 when the run already finished.',
    inputSchema: {
      type: 'object',
      properties: { ...RUN_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['runId'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { runId, idempotencyKey: key } = parseArgs(RunKeyArgs, args);
      return apiPost(`/v1/workflow-runs/${enc(runId)}/cancel`, {}, key);
    },
  },
  {
    name: 'retry_workflow_run',
    description:
      'Retry a FAILED run from the node that failed: a new run seeded from the failed run\'s checkpoint, so nodes ' +
      'that already succeeded are not repeated. Returns { runId, retryOfRunId }. 409 unless the run failed.',
    inputSchema: {
      type: 'object',
      properties: { ...RUN_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['runId'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { runId, idempotencyKey: key } = parseArgs(RunKeyArgs, args);
      return apiPost(`/v1/workflow-runs/${enc(runId)}/retry`, {}, key);
    },
  },
];
