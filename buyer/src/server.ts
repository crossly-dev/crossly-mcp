/**
 * The MCP server both transports run: the stdio binary (index.ts) and the hosted Streamable HTTP endpoint the
 * Crossly api serves at https://crossly.net/shop/mcp (hosted.ts). One factory, so the two can never answer
 * `tools/list` or `tools/call` differently. The seller server's twin is packages/mcp/src/server.ts.
 *
 * Auth is not here. A tool handler calls the api through api.ts, which uses the client in scope: the env-built
 * one on stdio, the caller's own token on the hosted endpoint (runWithClient).
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

import { listedTool } from './annotations.js';
import { compactListedTool } from './compact.js';
import { TOOL_INDEX } from './registry.js';
import type { ToolDef } from './tools/types.js';

const SERVER_NAME = '@crossly/buyer-mcp';
export const SERVER_VERSION = '0.2.1';

export function createToolServer(
  tools: readonly ToolDef[],
  instructions?: string,
  /** `compact`: list the tools in their compact form (compact.ts). Calling a tool is the same either way. */
  options: { compact?: boolean } = {},
): Server {
  // Dispatch goes through the registry's one index; `served` narrows it to the tools this server lists, so a tool
  // outside the chosen toolsets cannot be called by name.
  const served = new Set(tools.map((t) => t.name));
  const listed = options.compact ? (t: ToolDef) => compactListedTool(listedTool(t)) : listedTool;
  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} }, ...(instructions ? { instructions } : {}) },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(listed),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const tool = served.has(name) ? TOOL_INDEX.get(name) : undefined;
    if (!tool) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text:
              `Unknown tool: ${name}. Use tools/list to discover what is available. ` +
              'Note this is the BUYER server — store-management tools live in @crossly/mcp.',
          },
        ],
      };
    }
    try {
      const result = await tool.handler((args ?? {}) as Record<string, unknown>);
      const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      return { content: [{ type: 'text', text }] };
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: toolErrorText(err) }] };
    }
  });

  return server;
}

const MAX_DETAILS_CHARS = 2000;

/**
 * The text of a failed tool call: the API's own message, then its HTTP status and machine code (and details and
 * correlation id when it sent them), so the model can act on the refusal ("insufficient_scope", a validation field)
 * instead of seeing a bare "Request failed". Errors that are not API errors keep their message as is.
 */
function toolErrorText(err: unknown): string {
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
