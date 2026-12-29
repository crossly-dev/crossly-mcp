/**
 * The AI disclosure (ai-disclosure.ts). Anthropic's Connectors Directory refused the server on 2026-12-28 because
 * tools hand part of a request to another AI model without saying so or naming who runs it. These hold the sentence
 * on every such tool in every toolset, the same companies in the instructions and the README, and the default list
 * free of any AI tool that says nothing.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  AI_OUTPUT_READERS,
  AI_PROVIDER_COMPANIES,
  AI_PROVIDER_LIST,
  AI_TOOL_NOTES,
  aiServerNote,
  withAiDisclosure,
} from '../ai-disclosure.js';
import { listedTool } from '../annotations.js';
import { compactListedTool } from '../compact.js';
import { handleHostedMcpPost } from '../hosted.js';
import { ALL_TOOLS } from '../registry.js';
import { selectTools } from '../toolsets.js';

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const README = readFileSync(join(PACKAGE_DIR, 'README.md'), 'utf8');

async function hosted(method: string, toolsets?: string, params: unknown = {}) {
  const res = await handleHostedMcpPost({
    body: { jsonrpc: '2.0', id: 1, method, params },
    toolsets,
    client: { baseUrl: 'http://localhost', token: 'test' },
  } as unknown as Parameters<typeof handleHostedMcpPost>[0]);
  return (res.body as { result: Record<string, unknown> }).result;
}

type Listed = { name: string; description: string };
const hostedList = async (toolsets?: string) => (await hosted('tools/list', toolsets)).tools as Listed[];
const initialize = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } };

/** The tools whose sentence says a model is called (the readers only say none is). */
const CALLERS = Object.keys(AI_TOOL_NOTES).filter((name) => !AI_OUTPUT_READERS.includes(name));

describe('every tool that sends something to an outside AI model says so and names who runs it', () => {
  it('each sentence names every company a seller can choose, and what happens with none', () => {
    expect(CALLERS).toEqual([
      'magic_scan',
      'magic_synthesize',
      'listing_magic_fill',
      'inbox_ai_suggest',
      'import_listing_by_url',
      'start_import',
      'crosspost_listing',
      'update_listing',
    ]);
    for (const name of CALLERS) {
      const note = AI_TOOL_NOTES[name]!;
      expect(note.startsWith('AI: '), name).toBe(true);
      expect(note, name).toContain('an AI model run by');
      for (const company of AI_PROVIDER_COMPANIES) expect(note, `${name}: ${company}`).toContain(company);
      expect(note, name).toMatch(/With none set, /);
    }
    for (const name of AI_OUTPUT_READERS) expect(AI_TOOL_NOTES[name], name).toMatch(/calls no AI model/);
  });

  it('every name is a registered tool', () => {
    const names = new Set(ALL_TOOLS.map((t) => t.name));
    for (const name of Object.keys(AI_TOOL_NOTES)) expect(names.has(name), name).toBe(true);
  });

  it('the default list serves each sentence whole, at the end of the description', async () => {
    const served = new Map((await hostedList()).map((t) => [t.name, t.description]));
    for (const [name, note] of Object.entries(AI_TOOL_NOTES)) {
      expect(served.has(name), `${name} is in the default list`).toBe(true);
      expect(served.get(name)!.endsWith(` ${note}`), name).toBe(true);
    }
  });

  it('a named toolset and the stdio list serve it too, after the full description', async () => {
    const full = new Map((await hostedList('all')).map((t) => [t.name, t.description]));
    for (const tool of ALL_TOOLS) {
      const note = AI_TOOL_NOTES[tool.name];
      const listed = listedTool(tool).description;
      expect(listed, tool.name).toBe(note ? `${tool.description} ${note}` : tool.description);
      expect(full.get(tool.name), tool.name).toBe(listed);
    }
    expect(withAiDisclosure('list_orders', 'x')).toBe('x');
  });

  it('a long description is clipped before the sentence, never through it', () => {
    const tool = ALL_TOOLS.find((t) => t.name === 'magic_scan')!;
    const long = { ...listedTool(tool), name: 'not_overridden' };
    const note = AI_TOOL_NOTES.magic_scan!;
    // No sentence for this made-up name: the text is clipped as a whole.
    expect(compactListedTool(long).description.length).toBeLessThan(long.description.length);
    const kept = compactListedTool(listedTool({ ...tool, description: `${'Sentence one is here. '.repeat(40)}` }));
    expect(kept.description.endsWith(` ${note}`)).toBe(true);
  });

  it('no other default tool talks about AI without the sentence', async () => {
    // A default tool whose text mentions AI, a model or generated text must be in AI_TOOL_NOTES (or be reworded):
    // this is what the directory's reviewer looks for.
    const aiWords = /\bAI\b|\bLLM\b|\bGPT\b|language model|vision model|machine learning|\bgenerated? by\b/i;
    const silent = (await hostedList())
      .filter((t) => !AI_TOOL_NOTES[t.name] && aiWords.test(t.description))
      .map((t) => t.name);
    expect(silent).toEqual([]);
  });
});

describe('the same disclosure in the instructions and the README', () => {
  it('the default instructions name the tools and the companies', async () => {
    const instructions = (await hosted('initialize', undefined, initialize)).instructions as string;
    expect(instructions).toContain(aiServerNote(selectTools(undefined, 'directory').tools.map((t) => t.name)));
    for (const name of CALLERS) expect(instructions, name).toContain(name);
    for (const company of AI_PROVIDER_COMPANIES) expect(instructions, company).toContain(company);
    expect(instructions).toContain(AI_PROVIDER_LIST);
  });

  it('a toolset with none of those tools says nothing about AI models', async () => {
    expect(aiServerNote(['list_orders', 'magic_get_draft'])).toBe('');
    const instructions = (await hosted('initialize', 'money', initialize)).instructions as string;
    expect(instructions).not.toContain('AI models:');
    const listings = (await hosted('initialize', 'listings', initialize)).instructions as string;
    expect(listings).toContain('AI models: magic_scan');
  });

  it('the README has an "AI models used" section naming every tool and every company', () => {
    const start = README.indexOf('## AI models used');
    expect(start).toBeGreaterThan(0);
    const section = README.slice(start, README.indexOf('\n## ', start + 5));
    for (const name of Object.keys(AI_TOOL_NOTES)) expect(section, name).toContain(`\`${name}\``);
    for (const company of AI_PROVIDER_COMPANIES) expect(section, company).toContain(company);
    expect(section).toContain('image search service');
  });
});
