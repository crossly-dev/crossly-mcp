/**
 * Argument validation for the workflow tools (zod 4). The JSON Schema in each tool's `inputSchema` is what the
 * agent sees; these schemas are what the handler enforces before any HTTP call, so a malformed call fails with
 * a message naming the field instead of a 400 from the server (or, worse, a request that half-means something).
 */
import { z } from 'zod';

import { IDEMPOTENCY_PROP } from '../types.js';

export const uuid = z.uuid();
export const idempotencyKey = z.string().min(1).max(255).optional();

export const WorkflowItemArg = z.object({ json: z.record(z.string(), z.unknown()), pairedItem: z.number().int().min(0).optional() });

/** Structural check only; the server's validator decides whether the graph runs (validate_workflow). */
export const WorkflowGraphArg = z.looseObject({
  version: z.literal(1).default(1),
  nodes: z.array(
    z.looseObject({
      id: z.string().min(1).max(40),
      type: z.string().min(1),
      name: z.string().min(1),
      params: z.record(z.string(), z.unknown()).default({}),
      position: z.object({ x: z.number(), y: z.number() }).default({ x: 0, y: 0 }),
    }),
  ),
  edges: z.array(
    z.looseObject({
      id: z.string().min(1),
      source: z.string().min(1),
      sourcePort: z.string().min(1),
      target: z.string().min(1),
      targetPort: z.string().min(1),
    }),
  ),
});

export const SelectionArgs = {
  items: z.array(WorkflowItemArg).min(1).max(1000).optional(),
  listingIds: z.array(uuid).min(1).max(1000).optional(),
  orderIds: z.array(uuid).min(1).max(1000).optional(),
  inventoryItemIds: z.array(uuid).min(1).max(1000).optional(),
  triggerNodeId: z.string().min(1).max(64).optional(),
};

/** Exactly one selection kind, the rule the server enforces too. */
export function oneSelection(v: Record<string, unknown>): boolean {
  return ['items', 'listingIds', 'orderIds', 'inventoryItemIds'].filter((k) => Array.isArray(v[k])).length === 1;
}

export const SELECTION_REFINE = {
  message: 'Pass exactly one of items, listingIds, orderIds or inventoryItemIds.',
} as const;

/** Parse tool args; a failure names every bad field. */
export function parseArgs<T extends z.ZodType>(schema: T, args: unknown): z.infer<T> {
  const parsed = schema.safeParse(args ?? {});
  if (parsed.success) return parsed.data;
  throw new Error(`Invalid arguments:\n${z.prettifyError(parsed.error)}`);
}

/** Drop undefined keys (the SDK skips them in queries, but bodies would carry them). */
export function compact<T extends Record<string, unknown>>(v: T): Partial<T> {
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as Partial<T>;
}

// ─── Shared JSON Schema fragments (what the agent reads) ───────────────────────────────────────────────────────

export const WORKFLOW_ID_PROP = {
  id: { type: 'string', format: 'uuid', description: 'Workflow UUID from list_workflows.' },
} as const;

export const RUN_ID_PROP = {
  runId: { type: 'string', format: 'uuid', description: 'Workflow run UUID from list_workflow_runs or a run/test call.' },
} as const;

export const GRAPH_PROP = {
  graph: {
    type: 'object',
    description:
      'The workflow graph: { version: 1, nodes: [{ id, type, name, params, position: { x, y } }], edges: [{ id, ' +
      'source, sourcePort, target, targetPort }], settings? }. Node `type` keys, their `params` and their ports ' +
      'come from get_workflow_catalog — never invent one. Triggers start with "on." and have no input; most ' +
      'nodes take input port "main" and emit on "main" (flow.if: "true"/"false"; flow.switch: "case_0".. + ' +
      '"fallback"). Params may be expressions: "{{ $json.listingId }}" (the current item), "{{ $trigger.x }}", ' +
      '"{{ $node(\\"Node name\\").json.x }}". Entity params default to the canonical expression, so a node after ' +
      'one that produced a listing needs no listingId. Money params are integer CENTS.',
  },
} as const;

export const SELECTION_PROPS = {
  items: {
    type: 'array',
    items: { type: 'object' },
    description: 'Trigger items to run with, each { json: {...} } (up to 1,000). One selection kind per call.',
  },
  listingIds: {
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    description: 'Run with one item per listing (up to 1,000). One selection kind per call.',
  },
  orderIds: {
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    description: 'Run with one item per order (up to 1,000). One selection kind per call.',
  },
  inventoryItemIds: {
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    description: 'Run with one item per inventory item (up to 1,000). One selection kind per call.',
  },
  triggerNodeId: {
    type: 'string',
    description: 'Which trigger node to start from when the workflow has several (default: on.manual, else the first).',
  },
} as const;

export { IDEMPOTENCY_PROP };
