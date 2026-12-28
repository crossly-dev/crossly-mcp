/**
 * The hosted default's `tools/list`, as a directory reads it. Anthropic's Connectors Directory refuses a server whose
 * listing text and tool list are over 250 KB together, whose single tool is over 100 KB, or whose schemas nest very
 * deep. The seller server holds its default under 200 KB (packages/mcp/src/__tests__/directory-size.test.ts); the
 * buyer default is far smaller, and these hold it there.
 */
import { describe, expect, it } from 'vitest';

import { listedTool } from '../annotations.js';
import { MAX_PROPERTY_DESCRIPTION, MAX_SCHEMA_LEVEL, MAX_TOOL_DESCRIPTION } from '../compact.js';
import { handleHostedBuyerMcpPost } from '../hosted.js';
import { selectTools } from '../toolsets.js';

type Listed = { name: string; description: string; inputSchema: unknown };

const noClient = {
  http: {
    request: async () => {
      throw new Error('tools/list reaches no API');
    },
  },
};

async function hostedList(toolsets?: string): Promise<Listed[]> {
  const res = await handleHostedBuyerMcpPost({
    body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    toolsets,
    client: noClient,
  });
  return (res.body as { result: { tools: Listed[] } }).result.tools;
}

/** How many objects deep a JSON value goes. */
function jsonDepth(value: unknown): number {
  if (typeof value !== 'object' || value === null) return 0;
  return 1 + Math.max(0, ...Object.values(value).map(jsonDepth));
}

/** Every `description` string below the tool's own, at any depth. */
function propertyDescriptions(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([k, v]) =>
    k === 'description' && typeof v === 'string' ? [v] : propertyDescriptions(v),
  );
}

describe('the hosted default tool list fits the directory limits', () => {
  it('is under 100 KB in all, with no tool near the per-tool limit', async () => {
    const tools = await hostedList();
    // 42 tools, about 33 KB on 2026-12-27. The directory's limit is 250 KB with the listing text.
    expect(Buffer.byteLength(JSON.stringify({ tools }))).toBeLessThan(100_000);
    expect(Math.max(...tools.map((t) => Buffer.byteLength(JSON.stringify(t))))).toBeLessThan(20_000);
  });

  it('has no deep schema and no overlong description', async () => {
    const tools = await hostedList();
    // A schema level is two JSON levels (properties, then the property); +1 for the leaf's own keywords.
    const deepest = Math.max(...tools.map((t) => jsonDepth(t.inputSchema)));
    expect(deepest).toBeLessThanOrEqual(MAX_SCHEMA_LEVEL * 2 + 1);
    expect(tools.filter((t) => t.description.length > MAX_TOOL_DESCRIPTION + 3).map((t) => t.name)).toEqual([]);
    for (const t of tools) {
      for (const d of propertyDescriptions(t.inputSchema)) {
        expect(d.length, t.name).toBeLessThanOrEqual(MAX_PROPERTY_DESCRIPTION + 3);
      }
    }
  });

  it('serves the same tool names as the directory toolset, compact', async () => {
    const tools = await hostedList();
    expect(tools.map((t) => t.name)).toEqual(selectTools(undefined).tools.map((t) => t.name));
    const full = new Map(selectTools(undefined).tools.map((t) => [t.name, listedTool(t)]));
    // At least one description is long enough to be cut, so the compact form is really what is served.
    expect(tools.some((t) => t.description.length < full.get(t.name)!.description.length)).toBe(true);
  });

  it('serves a named toolset in full', async () => {
    const served = await hostedList('shopping');
    const byName = new Map(selectTools('shopping').tools.map((t) => [t.name, listedTool(t)]));
    for (const t of served) expect(t.description).toBe(byName.get(t.name)!.description);
    expect(served.map((t) => t.name)).toContain('offer_on_listing');
  });

  it('answers initialize with the server name and instructions, and 400s an unknown toolset', async () => {
    const init = await handleHostedBuyerMcpPost({
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } },
      },
      client: noClient,
    });
    expect(init.status).toBe(200);
    const result = (init.body as { result: { serverInfo: { name: string }; instructions: string } }).result;
    expect(result.serverInfo.name).toBe('@crossly/buyer-mcp');
    expect(result.instructions).toContain('never tell the person something was bought');
    const bad = await handleHostedBuyerMcpPost({
      body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      toolsets: 'nope',
      client: noClient,
    });
    expect(bad.status).toBe(400);
  });
});
