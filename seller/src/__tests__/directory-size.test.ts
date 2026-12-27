/**
 * The hosted default's `tools/list`, as Anthropic's Connectors Directory reads it. The directory refuses a server whose
 * listing text and tool list are over 250 KB together, whose single tool is over 100 KB, or whose schemas nest very
 * deep (rejection of 2026-12-16: the list was 423 KB, 14 levels deep). These hold the served list well inside that.
 */
import { describe, expect, it } from 'vitest';

import { listedTool } from '../annotations.js';
import {
  clipText,
  compactListedTool,
  MAX_PROPERTY_DESCRIPTION,
  MAX_SCHEMA_LEVEL,
  MAX_TOOL_DESCRIPTION,
} from '../compact.js';
import { leftOutOfDirectory } from '../directory.js';
import { handleHostedMcpPost } from '../hosted.js';
import { selectTools } from '../toolsets.js';

type Listed = { name: string; description: string; inputSchema: unknown };

async function hostedList(toolsets?: string): Promise<Listed[]> {
  const res = await handleHostedMcpPost({
    body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    toolsets,
    client: { baseUrl: 'http://localhost', token: 'test' },
  } as unknown as Parameters<typeof handleHostedMcpPost>[0]);
  return (res.body as { result: { tools: Listed[] } }).result.tools;
}

/** How many objects deep a JSON value goes. */
function jsonDepth(value: unknown): number {
  if (typeof value !== 'object' || value === null) return 0;
  return 1 + Math.max(0, ...Object.values(value).map(jsonDepth));
}

describe('the hosted default tool list fits the Connectors Directory limits', () => {
  it('is under 200 KB in all, with no tool near 100 KB', async () => {
    const tools = await hostedList();
    // The limit is 250 KB with the listing text; 200 KB leaves room for it. 147 tools, about 195 KB on 2026-12-27.
    expect(Buffer.byteLength(JSON.stringify({ tools }))).toBeLessThan(200_000);
    expect(Math.max(...tools.map((t) => Buffer.byteLength(JSON.stringify(t))))).toBeLessThan(20_000);
  });

  it('has no deep schema and no overlong description', async () => {
    const tools = await hostedList();
    // A schema level is two JSON levels (properties, then the property); +1 for the leaf's own keywords.
    const deepest = Math.max(...tools.map((t) => jsonDepth(t.inputSchema)));
    expect(deepest).toBeLessThanOrEqual(MAX_SCHEMA_LEVEL * 2 + 1);
    expect(tools.filter((t) => t.description.length > MAX_TOOL_DESCRIPTION + 3).map((t) => t.name)).toEqual([]);
  });

  it('serves the same tool names as the directory toolset, and none that is left out for size', async () => {
    const tools = await hostedList();
    expect(tools.map((t) => t.name)).toEqual(selectTools(undefined, 'directory').tools.map((t) => t.name));
    expect(tools.filter((t) => leftOutOfDirectory(t.name)).map((t) => t.name)).toEqual([]);
  });

  it('serves a named toolset in full', async () => {
    const full = await hostedList('listings');
    const byName = new Map(selectTools('listings', 'directory').tools.map((t) => [t.name, listedTool(t)]));
    for (const t of full) expect(t.description).toBe(byName.get(t.name)!.description);
    expect(full.map((t) => t.name)).toContain('bulk_update_listings');
  });
});

describe('compactListedTool', () => {
  it('cuts a long description at a sentence end and leaves a short one alone', () => {
    expect(clipText('Short.', 50)).toBe('Short.');
    const long = `${'First sentence here. '.repeat(3)}${'x'.repeat(80)}`;
    expect(clipText(long, 70)).toBe('First sentence here. First sentence here. First sentence here.');
    expect(clipText('word '.repeat(40), 50).endsWith('...')).toBe(true);
  });

  it('flattens a schema below the level limit and names the keys it dropped', () => {
    const tool = {
      name: 'x',
      title: 'X',
      description: 'd',
      annotations: { title: 'X', readOnlyHint: true },
      inputSchema: {
        type: 'object',
        properties: {
          a: {
            type: 'object',
            properties: {
              b: {
                type: 'object',
                properties: {
                  c: { type: 'object', description: 'The c.', required: ['d'], properties: { d: { type: 'string' } } },
                },
              },
            },
          },
          note: { type: 'string', description: 'y'.repeat(MAX_PROPERTY_DESCRIPTION + 50) },
        },
        required: ['a'],
      },
    } as unknown as ReturnType<typeof listedTool>;
    const out = compactListedTool(tool).inputSchema as unknown as {
      required: string[];
      properties: {
        a: { properties: { b: { properties: { c: Record<string, unknown> } } } };
        note: { description: string };
      };
    };
    expect(out.required).toEqual(['a']);
    expect(out.properties.a.properties.b.properties.c).toEqual({ type: 'object', description: 'The c. Keys: d.' });
    expect(out.properties.note.description.length).toBeLessThanOrEqual(MAX_PROPERTY_DESCRIPTION + 3);
  });
});
