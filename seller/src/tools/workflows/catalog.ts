import { z } from 'zod';

import { apiGet, apiPost } from '../../api.js';
import type { ToolDef } from '../types.js';
import { compact, IDEMPOTENCY_PROP, idempotencyKey, parseArgs, uuid, WorkflowItemArg } from './_args.js';

/**
 * The workflow catalog, templates, approvals and live sales (list, end now).
 *
 * The catalog is large (every node type with its params and output fields), so get_workflow_catalog filters it
 * here, after the call: by group, kind or type, by a search term, and in a `summary` form (type, label,
 * description) for browsing before fetching the full spec of the few nodes a graph needs.
 */

const enc = encodeURIComponent;

const NODE_GROUPS = [
  'triggers',
  'listings',
  'pricing',
  'sales',
  'inventory',
  'orders',
  'shipping',
  'offers',
  'inbox',
  'social',
  'account',
  'ai',
  'storefront',
  'money',
  'notify',
  'integrations',
  'lookup',
  'flow',
  'data',
] as const;
const NODE_KINDS = ['trigger', 'action', 'read', 'flow', 'data'] as const;

const CatalogArgs = z.object({
  group: z.enum(NODE_GROUPS).optional(),
  kind: z.enum(NODE_KINDS).optional(),
  types: z.array(z.string().min(1)).min(1).max(50).optional(),
  q: z.string().min(1).max(100).optional(),
  summary: z.boolean().default(false),
});
const TemplatesArgs = z.object({
  category: z.string().min(1).max(80).optional(),
  q: z.string().min(1).max(200).optional(),
});
const UseTemplateArgs = z.object({
  templateId: z.string().min(1).max(120),
  setup: z.record(z.string(), z.unknown()).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  activate: z.boolean().optional(),
  idempotencyKey,
});
const ApprovalsArgs = z.object({
  status: z
    .array(z.enum(['pending', 'approved', 'rejected', 'expired']))
    .min(1)
    .max(4)
    .optional(),
  workflowId: uuid.optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
const DecideArgs = z.object({
  approvalId: uuid,
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(2000).optional(),
  idempotencyKey,
});
const EndSaleArgs = z.object({ saleEventId: uuid, idempotencyKey });
const PreviewArgs = z.object({
  value: z.unknown(),
  item: z.record(z.string(), z.unknown()).optional(),
  trigger: z.record(z.string(), z.unknown()).optional(),
  nodes: z.record(z.string(), z.array(WorkflowItemArg)).optional(),
  runId: uuid.optional(),
  workflowId: uuid.optional(),
});

interface CatalogNode {
  type: string;
  kind?: string;
  group?: string;
  label?: string;
  description?: string;
  keywords?: string[];
  risk?: string;
  status?: string;
  [key: string]: unknown;
}

/** Narrow the catalog response to what the call asked for. Exported for its test. */
export function filterCatalog(response: unknown, args: z.infer<typeof CatalogArgs>): unknown {
  const envelope = (response ?? {}) as { data?: Record<string, unknown> };
  const catalog = envelope.data;
  if (!catalog || !Array.isArray(catalog.nodes)) return response;
  const q = args.q?.toLowerCase();
  const types = args.types ? new Set(args.types) : null;
  const nodes = (catalog.nodes as CatalogNode[]).filter((n) => {
    if (args.group && n.group !== args.group) return false;
    if (args.kind && n.kind !== args.kind) return false;
    if (types && !types.has(n.type)) return false;
    if (q) {
      const hay = [n.type, n.label, n.description, ...(n.keywords ?? [])].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const shaped = args.summary
    ? nodes.map((n) => ({
        type: n.type,
        kind: n.kind,
        group: n.group,
        label: n.label,
        description: n.description,
        risk: n.risk,
        ...(n.status ? { status: n.status } : {}),
      }))
    : nodes;
  return { data: { ...catalog, nodes: shaped, nodeCount: shaped.length } };
}

export const workflowCatalog: ToolDef[] = [
  {
    name: 'get_workflow_catalog',
    operation: 'getWorkflowCatalog',
    description:
      'The building blocks for a workflow graph: every node type (its params with types/defaults/options, input ' +
      'and output ports, output item fields, risk — read/write/destructive/money — and which platforms it can act ' +
      'on), capability → platforms (and which the seller has connected), expression helpers and bindings, and ' +
      'condition operators. Read it before writing a graph; never guess a node type or param key. Use summary=true ' +
      'with group/q to browse, then types=[…] for the full specs you need.',
    inputSchema: {
      type: 'object',
      properties: {
        group: {
          type: 'string',
          enum: [...NODE_GROUPS],
          description:
            'Only nodes of this picker group: triggers, listings, pricing, sales, inventory, orders, shipping, offers, ' +
            'inbox, social, account, ai, storefront, money, notify, integrations, lookup (get./find./analytics. reads; ' +
            'analytics.metric, analytics.report; the on.analytics.threshold trigger is in triggers), flow ' +
            '(if/switch/wait/approval/loop/merge), data (set/aggregate/code-free transforms).',
        },
        kind: {
          type: 'string',
          enum: [...NODE_KINDS],
          description:
            'Only nodes of this kind: trigger (starts a run), action (changes something), read (lookup, no side ' +
            'effect), flow (routing), data (reshaping items).',
        },
        types: {
          type: 'array',
          items: { type: 'string' },
          description: 'Only these exact node types, e.g. ["on.listing.sold", "listing.price_drop"].',
        },
        q: { type: 'string', description: 'Search node type, label, description and keywords.' },
        summary: {
          type: 'boolean',
          description: 'true = only type, kind, group, label, description and risk per node (small). Default false.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const a = parseArgs(CatalogArgs, args);
      return filterCatalog(await apiGet('/v1/workflows/catalog'), a);
    },
  },
  {
    name: 'list_workflow_templates',
    operation: 'listWorkflowTemplates',
    description:
      'Ready-made workflows (weekend sale, stale-listing markdowns, offer responder, ship-by alerts, relists, ' +
      'shares…): each a complete graph plus the `setup` fields use_workflow_template asks for.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Exact category, e.g. "Sales & markdowns", "Offers", "Shipping".' },
        q: { type: 'string', description: 'Search name, description, category and tags.' },
      },
      additionalProperties: false,
    },
    handler: async (args) => apiGet('/v1/workflows/templates', compact(parseArgs(TemplatesArgs, args))),
  },
  {
    name: 'use_workflow_template',
    operation: 'createWorkflowTemplateUse',
    description:
      'Create a workflow from a template. `setup` fills the template\'s setup fields, keyed "nodeId.paramKey" ' +
      "(see the template's setup list). activate=true activates it when it validates. Returns { workflow, issues, " +
      'activated }.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: 'Template id from list_workflow_templates.' },
        setup: {
          type: 'object',
          description:
            'Setup values keyed "nodeId.paramKey", e.g. { "sale.percent": 20 }. Money params are integer CENTS.',
        },
        name: { type: 'string', description: 'Name for the new workflow (default: the template name).' },
        activate: { type: 'boolean', description: 'Activate right away when the graph validates. Default false.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['templateId'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { templateId, idempotencyKey: key, ...body } = parseArgs(UseTemplateArgs, args);
      return apiPost(`/v1/workflows/templates/${enc(templateId)}/use`, compact(body), key);
    },
  },
  {
    name: 'list_workflow_approvals',
    operation: 'listWorkflowApprovals',
    description:
      'Approval requests raised by flow.approval nodes (a run parked until the seller decides). Pending only ' +
      'unless status says otherwise. Each has a title, body and the items awaiting the decision.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'array',
          items: { type: 'string', enum: ['pending', 'approved', 'rejected', 'expired'] },
          description: 'Statuses to include: pending (default), approved, rejected, expired (timed out).',
        },
        workflowId: { type: 'string', format: 'uuid', description: 'Only approvals of this workflow.' },
        page: { type: 'integer', minimum: 1, description: '1-indexed page. Default 1.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page (1-100). Default 25.' },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const { status, ...rest } = parseArgs(ApprovalsArgs, args);
      return apiGet('/v1/workflow-approvals', compact({ ...rest, status: status?.join(',') }));
    },
  },
  {
    name: 'decide_workflow_approval',
    description:
      'Approve or reject a pending approval: the parked run resumes down the "approved" or "rejected" port. Only ' +
      'decide what the seller asked you to. 409 when it was already decided (another device, Telegram, timeout).',
    inputSchema: {
      type: 'object',
      properties: {
        approvalId: { type: 'string', format: 'uuid', description: 'Approval id from list_workflow_approvals.' },
        decision: {
          type: 'string',
          enum: ['approved', 'rejected'],
          description: 'approved continues down the "approved" port; rejected down "rejected".',
        },
        note: { type: 'string', description: 'Optional note, visible to later nodes and in the run history.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['approvalId', 'decision'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { approvalId, idempotencyKey: key, ...body } = parseArgs(DecideArgs, args);
      return apiPost(`/v1/workflow-approvals/${enc(approvalId)}/decide`, compact(body), key);
    },
  },
  {
    name: 'list_active_sales',
    operation: 'listWorkflowSaleActive',
    description:
      'Every live or upcoming sale (a sales event a sale.start node runs): name, percent off, start and end, ' +
      'platforms, live/upcoming, listing count and the workflow that runs it.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => apiGet('/v1/workflows/sales/active'),
  },
  {
    name: 'end_workflow_sale',
    description:
      'End a sale now (a sales event from list_active_sales). A sale that has not started is cancelled; a live one ' +
      'closes and every discounted price is put back right away. Returns { id, ended, reverted } (reverted = ' +
      'listings restored). Confirm with the seller first.',
    inputSchema: {
      type: 'object',
      properties: {
        saleEventId: { type: 'string', format: 'uuid', description: 'The sale id (list_active_sales item id).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['saleEventId'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { saleEventId, idempotencyKey: key } = parseArgs(EndSaleArgs, args);
      return apiPost(`/v1/workflows/sales/${enc(saleEventId)}/end`, {}, key);
    },
  },
  {
    name: 'preview_workflow_expression',
    operation: 'createWorkflowExpressionPreview',
    description:
      'Resolve one param value with the engine\'s expression evaluator, e.g. "{{ $json.priceCents * 0.9 }}", ' +
      "against a sample item, the trigger item, earlier nodes' items or a stored run. Changes nothing. A bad " +
      'expression comes back as { ok: false, error } rather than failing.',
    inputSchema: {
      type: 'object',
      properties: {
        value: { description: 'The param value: any JSON; strings may contain {{ … }} expressions.' },
        item: { type: 'object', description: 'The current item ($json).' },
        trigger: { type: 'object', description: 'The trigger item ($trigger).' },
        nodes: { type: 'object', description: 'Node display name → its output items ([{ json }]), for $node("Name").' },
        runId: { type: 'string', format: 'uuid', description: 'Take $trigger and $node() items from this stored run.' },
        workflowId: { type: 'string', format: 'uuid', description: "Use this workflow's $vars and timezone." },
      },
      required: ['value'],
      additionalProperties: false,
    },
    handler: async (args) => apiPost('/v1/workflows/expressions/preview', compact(parseArgs(PreviewArgs, args))),
  },
];
