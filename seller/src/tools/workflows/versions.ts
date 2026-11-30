import { z } from 'zod';

import { apiGet, apiPost } from '../../api.js';
import type { ToolDef } from '../types.js';
import { compact, IDEMPOTENCY_PROP, idempotencyKey, parseArgs, uuid, WORKFLOW_ID_PROP } from './_args.js';

/**
 * Workflow versions, copies and portability: saved versions and restoring one, duplicating, export / import of a
 * portable crossly.workflow document, and rotating an on.webhook trigger's inbound URL.
 */

const enc = encodeURIComponent;
const name = z.string().trim().min(1).max(200);

const IdArgs = z.object({ id: uuid });
const RestoreArgs = z.object({
  id: uuid,
  v: z.number().int().min(1),
  version: z.number().int().min(1).optional(),
  idempotencyKey,
});
const DuplicateArgs = z.object({ id: uuid, name: name.optional(), idempotencyKey });
const ExportArgs = z.object({ id: uuid, pinnedData: z.boolean().optional() });
const ImportArgs = z.object({
  document: z.record(z.string(), z.unknown()),
  name: name.optional(),
  idempotencyKey,
});
const RotateArgs = z.object({ id: uuid, nodeId: z.string().min(1).max(64), withSecret: z.boolean().optional() });

export const workflowVersions: ToolDef[] = [
  {
    name: 'list_workflow_versions',
    description:
      'The saved versions of a workflow, newest first. restore_workflow_version brings an earlier one back.',
    inputSchema: { type: 'object', properties: { ...WORKFLOW_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: async (args) => {
      const { id } = parseArgs(IdArgs, args);
      return apiGet(`/v1/workflows/${enc(id)}/versions`);
    },
  },
  {
    name: 'restore_workflow_version',
    description:
      "Restore an earlier version's graph as a NEW version (history is kept). Pass `version` (the current version " +
      'you read) to refuse with 409 when someone saved meanwhile. Returns { workflow, issues }.',
    inputSchema: {
      type: 'object',
      properties: {
        ...WORKFLOW_ID_PROP,
        v: { type: 'integer', minimum: 1, description: 'The version number to restore (from list_workflow_versions).' },
        version: { type: 'integer', minimum: 1, description: 'The current workflow version you read (optional guard).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'v'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, v, idempotencyKey: key, ...body } = parseArgs(RestoreArgs, args);
      return apiPost(`/v1/workflows/${enc(id)}/versions/${enc(String(v))}/restore`, compact(body), key);
    },
  },
  {
    name: 'duplicate_workflow',
    description: 'Copy a workflow (graph, description, tags) into a new PAUSED workflow. Returns { workflow }.',
    inputSchema: {
      type: 'object',
      properties: {
        ...WORKFLOW_ID_PROP,
        name: { type: 'string', maxLength: 200, description: 'Name of the copy (default "<name> (copy)").' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, idempotencyKey: key, ...body } = parseArgs(DuplicateArgs, args);
      return apiPost(`/v1/workflows/${enc(id)}/duplicate`, compact(body), key);
    },
  },
  {
    name: 'export_workflow',
    description:
      'Export a workflow as a portable crossly.workflow document that import_workflow accepts (on this or another ' +
      'account). Credentials and account handles are stripped.',
    inputSchema: {
      type: 'object',
      properties: {
        ...WORKFLOW_ID_PROP,
        pinnedData: { type: 'boolean', description: "Keep the nodes' pinned test data. Default false." },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, pinnedData } = parseArgs(ExportArgs, args);
      return apiGet(
        `/v1/workflows/${enc(id)}/export`,
        compact({ pinnedData: pinnedData === undefined ? undefined : String(pinnedData) }),
      );
    },
  },
  {
    name: 'import_workflow',
    operation: 'createWorkflowImport',
    description:
      'Import a crossly.workflow document (from export_workflow) as a new PAUSED workflow. Integration and workflow ' +
      'references belong to the exporting account, so they are cleared and listed in `stripped`; re-pick them ' +
      'before activate_workflow. Returns { workflow, issues, stripped }.',
    inputSchema: {
      type: 'object',
      properties: {
        document: { type: 'object', description: 'The export document, exactly as export_workflow returned it.' },
        name: { type: 'string', maxLength: 200, description: "Name for the new workflow (default: the document's)." },
        ...IDEMPOTENCY_PROP,
      },
      required: ['document'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { idempotencyKey: key, ...body } = parseArgs(ImportArgs, args);
      return apiPost('/v1/workflows/import', compact(body), key);
    },
  },
  {
    name: 'rotate_workflow_webhook',
    description:
      'Issue a new inbound URL for an on.webhook trigger node; the old URL stops working at once. The URL (and the ' +
      'signing secret with withSecret=true) are shown ONCE — give them to the seller to store. Confirm first: ' +
      'anything calling the old URL breaks.',
    inputSchema: {
      type: 'object',
      properties: {
        ...WORKFLOW_ID_PROP,
        nodeId: { type: 'string', description: 'The on.webhook trigger node id (from get_workflow).' },
        withSecret: { type: 'boolean', description: 'Also issue an HMAC signing secret for the calls. Default false.' },
      },
      required: ['id', 'nodeId'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { id, nodeId, ...body } = parseArgs(RotateArgs, args);
      return apiPost(`/v1/workflows/${enc(id)}/webhooks/${enc(nodeId)}/rotate`, compact(body));
    },
  },
];
