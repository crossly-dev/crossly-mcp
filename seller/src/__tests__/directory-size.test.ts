/**
 * The hosted default's `tools/list`, as Anthropic's Connectors Directory reads it. Its limits, from the rejection of
 * 2026-12-28 (the list was 149 tools, 197 KB): at most 300 tools totalling under 120 KB; names unique, at most 64
 * letters, digits, underscores, dots or hyphens, not starting with a dot or hyphen; no invisible characters; values
 * of the right type; no very long title, description or instructions. An earlier one (2026-12-16, 423 KB and schemas
 * 14 levels deep) set the depth limit. These hold the served list inside all of that, with room to spare.
 */
import { describe, expect, it } from 'vitest';

import { AI_TOOL_NOTES } from '../ai-disclosure.js';
import { listedTool } from '../annotations.js';
import {
  clipText,
  compactListedTool,
  MAX_PROPERTY_DESCRIPTION,
  MAX_SCHEMA_LEVEL,
  MAX_TOOL_DESCRIPTION,
} from '../compact.js';
import { leftOutOfDirectory } from '../directory.js';
import { DIRECTORY_PROPERTY_TEXT, DIRECTORY_TOOL_TEXT } from '../directory-text.js';
import { handleHostedMcpPost } from '../hosted.js';
import { selectTools } from '../toolsets.js';
import { modern, resultOf } from './_modern.js';

type Listed = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
};

async function hosted(method: string, toolsets?: string, params: unknown = {}): Promise<Record<string, unknown>> {
  const res = await handleHostedMcpPost({
    body: { jsonrpc: '2.0', id: 1, method, params },
    toolsets,
    client: { baseUrl: 'http://localhost', token: 'test' },
  } as unknown as Parameters<typeof handleHostedMcpPost>[0]);
  return (res.body as { result: Record<string, unknown> }).result;
}

const hostedList = async (toolsets?: string) => (await hosted('tools/list', toolsets)).tools as Listed[];

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

/** How many objects deep a JSON value goes. */
function jsonDepth(value: unknown): number {
  if (typeof value !== 'object' || value === null) return 0;
  return 1 + Math.max(0, ...Object.values(value).map(jsonDepth));
}

/** Every string in a JSON value, object keys included, with where it is. */
function strings(value: unknown, path: string, out: [string, string][] = []): [string, string][] {
  if (typeof value === 'string') out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => strings(v, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      out.push([`${path} (key)`, key]);
      strings(v, `${path}.${key}`, out);
    }
  }
  return out;
}

/**
 * Characters a reader cannot see: C0 and C1 controls other than \n and \t, DEL, the soft hyphen, zero-width
 * characters, bidi marks and overrides, the word joiner and invisible operators, and the BOM.
 */
// eslint-disable-next-line no-control-regex -- control characters are exactly what this looks for
const INVISIBLE =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/;

const JSON_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array', 'null']);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStringList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** What is wrong with the TYPE of a JSON Schema keyword's value, anywhere in `schema` (empty when nothing is). */
function schemaTypeProblems(schema: unknown, path: string, out: string[] = []): string[] {
  if (typeof schema === 'boolean') return out; // `additionalProperties: false`, `items: true`
  if (!isObject(schema)) {
    out.push(`${path}: a schema must be an object or a boolean`);
    return out;
  }
  for (const [key, value] of Object.entries(schema)) {
    const at = `${path}.${key}`;
    const bad = (what: string) => out.push(`${at}: must be ${what}`);
    switch (key) {
      case 'type':
        if (
          !(typeof value === 'string'
            ? JSON_TYPES.has(value)
            : isStringList(value) && (value as string[]).every((t) => JSON_TYPES.has(t)))
        )
          bad('a JSON type name or a list of them');
        break;
      case 'description':
      case 'title':
      case 'format':
      case 'pattern':
      case '$ref':
        if (typeof value !== 'string') bad('a string');
        break;
      case 'required':
        if (!isStringList(value)) bad('a list of strings');
        break;
      case 'enum':
      case 'examples':
        if (!Array.isArray(value)) bad('a list');
        break;
      case 'minimum':
      case 'maximum':
      case 'exclusiveMinimum':
      case 'exclusiveMaximum':
      case 'multipleOf':
        if (typeof value !== 'number') bad('a number');
        break;
      case 'minLength':
      case 'maxLength':
      case 'minItems':
      case 'maxItems':
      case 'minProperties':
      case 'maxProperties':
        if (!Number.isInteger(value) || (value as number) < 0) bad('a non-negative integer');
        break;
      case 'uniqueItems':
      case 'nullable':
        if (typeof value !== 'boolean') bad('a boolean');
        break;
      case 'properties':
      case 'patternProperties':
      case '$defs':
      case 'definitions':
        if (!isObject(value)) bad('an object');
        else for (const [name, child] of Object.entries(value)) schemaTypeProblems(child, `${at}.${name}`, out);
        break;
      case 'items':
      case 'additionalProperties':
      case 'not':
      case 'if':
      case 'then':
      case 'else':
      case 'contains':
      case 'propertyNames':
        schemaTypeProblems(value, at, out);
        break;
      case 'anyOf':
      case 'oneOf':
      case 'allOf':
      case 'prefixItems':
        if (!Array.isArray(value)) bad('a list of schemas');
        else value.forEach((child, i) => schemaTypeProblems(child, `${at}[${i}]`, out));
        break;
      default: // `default`, `const` and anything else may hold any JSON value
        break;
    }
  }
  return out;
}

describe('the hosted default tool list fits the Connectors Directory limits', () => {
  it('is under 118 KB in all (the limit is 120 KB), with no single tool large', async () => {
    const tools = await hostedList();
    // 93 tools, about 108 KB on 2026-12-28. Past 110 KB, shorten a text or move a tool out (directory.ts) rather
    // than raising this: the directory's own count may differ from ours by a little.
    expect(bytes(tools)).toBeLessThan(118_000);
    expect(bytes({ tools })).toBeLessThan(118_000);
    expect(Math.max(...tools.map(bytes))).toBeLessThan(6_000);
  });

  it('the 2026-07-28 path serves the same list, inside the same limit', async () => {
    const tools = await hostedList();
    const now = resultOf<{ tools: Listed[] }>(await modern('tools/list')).tools;
    expect(JSON.stringify(now)).toBe(JSON.stringify(tools));
    expect(bytes(now)).toBeLessThan(118_000);
  });

  it('has at most 300 tools, each with a unique name the directory accepts', async () => {
    const tools = await hostedList();
    expect(tools.length).toBeLessThanOrEqual(300);
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
    // At most 64 letters, digits, underscores, dots or hyphens; never starting with a dot or hyphen.
    expect(tools.filter((t) => !/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/.test(t.name)).map((t) => t.name)).toEqual([]);
  });

  it('has no invisible or control character in any name, title, description or schema string', async () => {
    const tools = await hostedList();
    const found = tools.flatMap((t) =>
      strings(t, t.name)
        .filter(([, text]) => INVISIBLE.test(text))
        .map(([path]) => path),
    );
    expect(found).toEqual([]);
    expect(INVISIBLE.test('a\u200Bb')).toBe(true);
    expect(INVISIBLE.test('\uFEFFa')).toBe(true);
    expect(INVISIBLE.test('a\u202Eb')).toBe(true);
    expect(INVISIBLE.test('a\u0007b')).toBe(true);
    expect(INVISIBLE.test('line one\nline two\tend')).toBe(false);
  });

  it('every value is of the right JSON type: the tool fields, the annotations and each schema keyword', async () => {
    const tools = await hostedList();
    const problems: string[] = [];
    for (const t of tools) {
      for (const key of ['name', 'title', 'description'] as const) {
        if (typeof t[key] !== 'string' || !t[key]) problems.push(`${t.name}.${key}: must be a non-empty string`);
      }
      if (!isObject(t.annotations)) problems.push(`${t.name}.annotations: must be an object`);
      else {
        if (typeof t.annotations.title !== 'string') problems.push(`${t.name}.annotations.title: must be a string`);
        for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) {
          if (typeof t.annotations[hint] !== 'boolean')
            problems.push(`${t.name}.annotations.${hint}: must be a boolean`);
        }
        if ('idempotentHint' in t.annotations && typeof t.annotations.idempotentHint !== 'boolean')
          problems.push(`${t.name}.annotations.idempotentHint: must be a boolean`);
      }
      if (!isObject(t.inputSchema) || t.inputSchema.type !== 'object' || !isObject(t.inputSchema.properties))
        problems.push(`${t.name}.inputSchema: must be an object schema with properties`);
      schemaTypeProblems(t.inputSchema, `${t.name}.inputSchema`, problems);
      // Every required argument is one the schema declares.
      const declared = new Set(Object.keys((t.inputSchema.properties ?? {}) as object));
      for (const name of (t.inputSchema.required ?? []) as string[]) {
        if (!declared.has(name)) problems.push(`${t.name}.inputSchema.required: "${name}" is not a property`);
      }
    }
    expect(problems).toEqual([]);
    expect(schemaTypeProblems({ type: 'strng' }, 'x')).toHaveLength(1);
    expect(schemaTypeProblems({ properties: { a: { required: 'a' } } }, 'x')).toHaveLength(1);
    expect(schemaTypeProblems({ items: { maxLength: '5' } }, 'x')).toHaveLength(1);
  });

  it('has no deep schema, no overlong text and nothing cut mid-sentence', async () => {
    const tools = await hostedList();
    // A schema level is two JSON levels (properties, then the property); +1 for the leaf's own keywords.
    const deepest = Math.max(...tools.map((t) => jsonDepth(t.inputSchema)));
    expect(deepest).toBeLessThanOrEqual(MAX_SCHEMA_LEVEL * 2 + 1);
    // The AI sentence (ai-disclosure.ts) is served whole, after a text that fits the limit on its own.
    const limit = (name: string) => MAX_TOOL_DESCRIPTION + (AI_TOOL_NOTES[name] ? AI_TOOL_NOTES[name].length + 1 : 0);
    expect(tools.filter((t) => t.description.length > limit(t.name)).map((t) => t.name)).toEqual([]);
    expect(tools.filter((t) => t.title.length > 60).map((t) => t.name)).toEqual([]);
    // A text clipText had to cut at a word ends in "...": write a short one in directory-text.ts instead.
    expect(tools.filter((t) => t.description.endsWith('...')).map((t) => t.name)).toEqual([]);
    const cutArguments = tools.flatMap((t) =>
      Object.entries(t.inputSchema.properties as Record<string, { description?: string }>)
        .filter(([, p]) => typeof p.description === 'string' && p.description.endsWith('...'))
        .map(([name]) => `${t.name}.${name}`),
    );
    expect(cutArguments).toEqual([]);
  });

  it('serves the same tool names as the directory toolset, and none that is left out for size', async () => {
    const tools = await hostedList();
    expect(tools.map((t) => t.name)).toEqual(selectTools(undefined, 'directory').tools.map((t) => t.name));
    expect(tools.filter((t) => leftOutOfDirectory(t.name)).map((t) => t.name)).toEqual([]);
  });

  it('keeps every tool the ChatGPT review test cases and the skill name', async () => {
    const names = new Set((await hostedList()).map((t) => t.name));
    for (const name of [
      'get_analytics_summary',
      'get_analytics_today',
      'list_orders',
      'list_conversations',
      'list_listings',
      'crosspost_listing',
      'list_crossly_offers',
      'respond_to_crossly_offer',
      'reply_to_conversation',
      'list_inventory',
      'get_listing',
      'get_analytics_timeseries',
    ]) {
      expect(names.has(name), name).toBe(true);
    }
  });

  it('a tool moved out of the default is still served by its named toolset, in full', async () => {
    const full = await hostedList('listings');
    const byName = new Map(selectTools('listings', 'directory').tools.map((t) => [t.name, listedTool(t)]));
    for (const t of full) expect(t.description).toBe(byName.get(t.name)!.description);
    expect(full.map((t) => t.name)).toContain('bulk_update_listings');
    const all = new Set((await hostedList('all')).map((t) => t.name));
    for (const name of ['get_niche_analytics', 'order_rates', 'list_locations', 'search_styles', 'merge_listings']) {
      expect(leftOutOfDirectory(name), name).toBe(true);
      expect(all.has(name), name).toBe(true);
    }
    expect((await hostedList('analytics')).map((t) => t.name)).toContain('get_niche_analytics');
  });
});

describe('the hand-written short texts (directory-text.ts)', () => {
  const tools = new Map(selectTools(undefined, 'directory').tools.map((t) => [t.name, t]));

  it('every tool text is for a default tool and fits uncut', () => {
    for (const [name, text] of Object.entries(DIRECTORY_TOOL_TEXT)) {
      expect(tools.has(name), `${name} is not a default tool: delete its text`).toBe(true);
      expect(text.length, name).toBeLessThanOrEqual(MAX_TOOL_DESCRIPTION);
    }
  });

  it('every argument text is for an argument of a default tool and fits uncut', () => {
    for (const [key, text] of Object.entries(DIRECTORY_PROPERTY_TEXT)) {
      const [tool, argument] = key.split('.') as [string, string];
      expect(
        tools.get(tool)?.inputSchema.properties[argument],
        `${key} is not an argument of a default tool`,
      ).toBeTruthy();
      expect(text.length, key).toBeLessThanOrEqual(MAX_PROPERTY_DESCRIPTION);
    }
  });

  it('is what the default list serves, and a named toolset keeps the full text', async () => {
    const served = new Map((await hostedList()).map((t) => [t.name, t]));
    for (const [name, text] of Object.entries(DIRECTORY_TOOL_TEXT)) {
      const note = AI_TOOL_NOTES[name];
      expect(served.get(name)!.description, name).toBe(note ? `${text} ${note}` : text);
    }
    for (const [key, text] of Object.entries(DIRECTORY_PROPERTY_TEXT)) {
      const [tool, argument] = key.split('.') as [string, string];
      const property = (served.get(tool)!.inputSchema.properties as Record<string, { description: string }>)[argument]!;
      expect(property.description, key).toBe(text);
    }
    const full = new Map((await hostedList('core')).map((t) => [t.name, t]));
    expect(full.get('crosspost_listing')!.description).toBe(listedTool(tools.get('crosspost_listing')!).description);
    expect(full.get('crosspost_listing')!.description).not.toBe(served.get('crosspost_listing')!.description);
  });

  it('never says how a marketplace is connected', async () => {
    // "Scrapely" is the name of a search service (ai-disclosure.ts), not a description of how anything is reached.
    const mechanism =
      /\bcookies?\b|\bextension\b|\bsession\b|\bsign(?:ed)?[- ]in\b|\blog(?:ged)?[- ]?in\b|\bscrap(?!ely\b)|\bharvest|\boauth\b|\btokens?\b|\bpassword/i;
    const hits = (await hostedList()).flatMap((t) =>
      strings({ description: t.description, inputSchema: t.inputSchema }, t.name)
        .filter(([path, text]) => !path.endsWith('(key)') && mechanism.test(text))
        .map(([path]) => path),
    );
    expect(hits).toEqual([]);
  });
});

describe('the other things the directory reads are small', () => {
  it('the instructions of initialize and server/discover are short, and the same', async () => {
    const instructions = (
      await hosted('initialize', undefined, {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      })
    ).instructions as string;
    // About 0.8 KB on 2026-12-28. Instructions are read on every connection: keep them to what a model must know.
    expect(instructions.length).toBeGreaterThan(100);
    expect(instructions.length).toBeLessThan(1_500);
    expect(INVISIBLE.test(instructions)).toBe(false);
    expect(resultOf<{ instructions: string }>(await modern('server/discover')).instructions).toBe(instructions);
  });

  it('resources/list, skills/list and events/list are a few KB each', async () => {
    // 2.2 KB, 0.7 KB and 2.9 KB on 2026-12-28.
    expect(bytes(await hosted('resources/list'))).toBeLessThan(8_000);
    const extensions = { 'io.modelcontextprotocol/skills': {}, 'io.modelcontextprotocol/events': {} };
    for (const method of ['skills/list', 'events/list']) {
      const out = await modern(method, {}, { extensions, principal: 'alice' });
      expect(out.status, method).toBe(200);
      expect(bytes(resultOf(out)), method).toBeLessThan(8_000);
    }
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

  it('keeps required, enum, types and additionalProperties of every default tool exactly', async () => {
    const served = new Map((await hostedList()).map((t) => [t.name, t]));
    for (const tool of selectTools(undefined, 'directory').tools) {
      const source = tool.inputSchema as unknown as Record<string, unknown>;
      const out = served.get(tool.name)!.inputSchema;
      expect(out.required, tool.name).toEqual(source.required);
      expect(out.additionalProperties, tool.name).toEqual(source.additionalProperties);
      expect(Object.keys(out.properties as object), tool.name).toEqual(Object.keys(source.properties as object));
      for (const [name, property] of Object.entries(source.properties as Record<string, Record<string, unknown>>)) {
        const kept = (out.properties as Record<string, Record<string, unknown>>)[name]!;
        for (const key of ['type', 'enum', 'required', 'additionalProperties', 'minimum', 'maximum', 'maxLength']) {
          if (key === 'additionalProperties' && typeof property[key] === 'object') continue; // a schema: compacted
          expect(kept[key], `${tool.name}.${name}.${key}`).toEqual(property[key]);
        }
      }
    }
  });
});
