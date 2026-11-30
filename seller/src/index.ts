#!/usr/bin/env node
/**
 * @crosslister/mcp-server — Model Context Protocol server for Crossly.
 *
 * Exposes the Crossly public API (read.ts + write.ts) as MCP tools so an
 * AI agent (Claude Desktop, Cursor, Cline, etc.) can run a reseller's
 * multi-marketplace store: list new items, crosspost, edit prices,
 * submit tracking, reply to buyers, review KPIs, etc.
 *
 * Transport: stdio. The host launches us, talks JSON-RPC over stdin/stdout,
 * tears us down at session end. No long-lived process or HTTP listener.
 * The same server (server.ts) is hosted over Streamable HTTP at
 * https://crossly.net/mcp by the Crossly api (hosted.ts) for clients that take a URL.
 *
 * Auth: every tool call uses the seller's PAT (CROSSLY_PAT env var).
 * Scopes on the PAT are enforced server-side — a token without
 * `listings:write` simply can't call crosspost_listing.
 *
 * Toolsets: `CROSSLY_TOOLSETS=listings,orders` (or `--toolsets=listings,orders`)
 * serves a slice of the registry; unset serves every tool (toolsets.ts).
 *
 * If you add a tool domain, add it to TOOL_DOMAINS in registry.ts and file it
 * under a toolset in toolset-groups.ts.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { requirePat } from './api.js';
import { ALL_TOOLS } from './registry.js';
import { createToolServer } from './server.js';
import { selectTools } from './toolsets.js';

function toolsetSpec(): string | undefined {
  const flag = process.argv.find((a) => a.startsWith('--toolsets='));
  return flag ? flag.slice('--toolsets='.length) : process.env.CROSSLY_TOOLSETS;
}

async function main(): Promise<void> {
  // Fail fast with a useful message if the user forgot the env var. This is
  // what the host-process error popup shows them, so be explicit.
  await requirePat();

  const spec = toolsetSpec();
  const tools = spec?.trim() ? selectTools(spec, 'all').tools : ALL_TOOLS;
  const server = createToolServer(tools);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdio transport keeps the process alive until the client disconnects.
}

main().catch((err) => {
  // Anything from main() before the transport connects (e.g. missing PAT)
  // lands here — write to stderr so the host's log shows it, then exit non-zero.
  // eslint-disable-next-line no-console
  console.error(`[crossly-mcp] fatal: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
