/**
 * The MCP server both transports run: the stdio binary (index.ts) and the hosted Streamable HTTP endpoint the
 * Crossly api serves at https://crossly.net/mcp (hosted.ts). One factory, so the two can never answer
 * `tools/list` or `tools/call` differently.
 *
 * Auth is not here. A tool handler calls the api through api.ts, which uses the client in scope: the env-built
 * one on stdio, the caller's own token on the hosted endpoint (runWithClient).
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

import { listedTool } from './annotations.js';
import type { ToolDef } from './tools/types.js';

export const SERVER_NAME = '@crossly/mcp';
export const SERVER_VERSION = '0.3.0';

export function createToolServer(tools: readonly ToolDef[], instructions?: string): Server {
  const index = new Map<string, ToolDef>(tools.map((t) => [t.name, t]));
  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} }, ...(instructions ? { instructions } : {}) },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(listedTool),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const tool = index.get(name);
    if (!tool) {
      return {
        isError: true,
        content: [
          { type: 'text', text: `Unknown tool: ${name}. Use the tools/list method to discover available tools.` },
        ],
      };
    }
    try {
      const result = await tool.handler((args ?? {}) as Record<string, unknown>);
      const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      return { content: [{ type: 'text', text }] };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { isError: true, content: [{ type: 'text', text: msg }] };
    }
  });

  return server;
}
