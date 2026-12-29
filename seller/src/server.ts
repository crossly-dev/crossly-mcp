/**
 * The MCP server both transports run: the stdio binary (index.ts) and the hosted Streamable HTTP endpoint the
 * Crossly api serves at https://crossly.net/mcp (hosted.ts). One factory, so the two can never answer
 * `tools/list` or `tools/call` differently.
 *
 * It also serves the MCP Apps views (views.ts) as `ui://` resources: `resources/list` and `resources/read`. A tool
 * with a view names its resource in `_meta.ui.resourceUri` (view-meta.ts); a host that supports the extension
 * declares it in ITS capabilities (`extensions['io.modelcontextprotocol/ui']`). The spec gives the server nothing to
 * declare beyond `resources`, and the hosted endpoint is stateless (it never sees the client's capabilities on a
 * `tools/list`), so the metadata is always sent: a host without the extension ignores it.
 *
 * Auth is not here. A tool handler calls the api through api.ts, which uses the client in scope: the env-built
 * one on stdio, the caller's own token on the hosted endpoint (runWithClient).
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { listedTool } from './annotations.js';
import { compactListedTool } from './compact.js';
import type { ToolDef } from './tools/types.js';
import { listedViewResources, readViewResource } from './views.js';

export const SERVER_NAME = '@crossly/mcp';
export const SERVER_VERSION = '0.3.1';

/** JSON-RPC error code MCP uses for a `resources/read` of a URI the server does not have. */
export const RESOURCE_NOT_FOUND = -32002;

export function createToolServer(
  tools: readonly ToolDef[],
  instructions?: string,
  /** `compact`: list the tools in their compact form (compact.ts). Calling a tool is the same either way. */
  options: { compact?: boolean } = {},
): Server {
  const index = new Map<string, ToolDef>(tools.map((t) => [t.name, t]));
  const listed = options.compact ? (t: ToolDef) => compactListedTool(listedTool(t)) : listedTool;
  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {}, resources: {} }, ...(instructions ? { instructions } : {}) },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(listed),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    runToolCall(index, request.params.name, request.params.arguments),
  );

  // The MCP Apps views: static, the same for every caller and every toolset (views.ts).
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: listedViewResources() }));
  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({ resourceTemplates: [] }));
  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const content = readViewResource(request.params.uri);
    if (!content) throw new McpError(RESOURCE_NOT_FOUND, 'Resource not found', { uri: request.params.uri });
    return { contents: [content] };
  });

  return server;
}

/** A `tools/call` answer: the tool's result as text, or its failure as a tool error (never a protocol error). */
export type ToolCallOutcome = {
  isError?: true;
  content: Array<{ type: 'text'; text: string }>;
};

/** One tool run: its raw answer (what the API returned), or the tool error to send back. */
export type ToolInvocation = { ok: true; value: unknown } | { ok: false; outcome: ToolCallOutcome };

/** Run one tool by name and keep its raw answer. A failure is already the tool error to answer with. */
export async function invokeTool(
  index: ReadonlyMap<string, ToolDef>,
  name: string,
  args: Record<string, unknown> | undefined,
): Promise<ToolInvocation> {
  const tool = index.get(name);
  if (!tool) {
    const text = `Unknown tool: ${name}. Use the tools/list method to discover available tools.`;
    return { ok: false, outcome: { isError: true, content: [{ type: 'text', text }] } };
  }
  try {
    return { ok: true, value: await tool.handler((args ?? {}) as Record<string, unknown>) };
  } catch (err) {
    return { ok: false, outcome: { isError: true, content: [{ type: 'text', text: toolErrorText(err) }] } };
  }
}

/** A tool's raw answer as the `tools/call` result: one text block (a string as is, anything else as JSON). */
export function toolResult(value: unknown): ToolCallOutcome {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: 'text', text }] };
}

/** Run one tool by name. Both protocol eras answer `tools/call` with this (server.ts, modern.ts). */
export async function runToolCall(
  index: ReadonlyMap<string, ToolDef>,
  name: string,
  args: Record<string, unknown> | undefined,
): Promise<ToolCallOutcome> {
  const run = await invokeTool(index, name, args);
  return run.ok ? toolResult(run.value) : run.outcome;
}

const MAX_DETAILS_CHARS = 2000;

/**
 * The text of a failed tool call: the API's own message, then its HTTP status and machine code (and details and
 * correlation id when it sent them), so the model can act on the refusal ("insufficient_scope", "label_exists",
 * a validation field) instead of seeing a bare "Request failed". Errors that are not API errors (a missing
 * argument a handler refused) keep their message as is.
 */
export function toolErrorText(err: unknown): string {
  if (!(err instanceof Error)) {
    const text = String(err ?? '');
    return text || 'The tool failed without an error message.';
  }
  const e = err as Error & { status?: unknown; code?: unknown; details?: unknown; correlationId?: unknown };
  const message = e.message || 'The tool failed without an error message.';
  if (typeof e.status !== 'number') return message;
  const code = typeof e.code === 'string' && e.code ? `, code ${e.code}` : '';
  const lines = [`${message} (HTTP ${e.status}${code})`];
  if (e.details !== undefined && e.details !== null) {
    let details: string;
    try {
      details = JSON.stringify(e.details);
    } catch {
      details = String(e.details); // a circular details object: its string form is still better than nothing
    }
    lines.push(`Details: ${details.length > MAX_DETAILS_CHARS ? `${details.slice(0, MAX_DETAILS_CHARS)}…` : details}`);
  }
  if (typeof e.correlationId === 'string' && e.correlationId) lines.push(`Correlation ID: ${e.correlationId}`);
  return lines.join('\n');
}
