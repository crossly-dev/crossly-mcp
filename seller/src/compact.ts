/**
 * The compact form of a listed tool: what the hosted endpoint serves for the default (`directory`) toolset.
 *
 * Anthropic's Connectors Directory reads `tools/list` and refuses a server whose list is too large (at most 300 tools
 * totalling under 120 KB) or whose schemas nest very deep. The full list was 423 KB with schemas 14 levels deep
 * (2026-12-16), so the default is served compact:
 *
 *   - a tool or argument that has a hand-written short text in directory-text.ts is served with that text;
 *   - a tool description longer than MAX_TOOL_DESCRIPTION, or a property description longer than
 *     MAX_PROPERTY_DESCRIPTION, is cut at the end of its last whole sentence (else at a word, with "...");
 *   - a schema below MAX_SCHEMA_LEVEL keeps its type and description but not its children; its description then
 *     names its keys, so the model still knows what the object takes.
 *
 * The sentence that names the AI model behind a tool (ai-disclosure.ts) is never cut: the text before it is clipped
 * on its own and the sentence is added whole.
 *
 * 2026-12-28: the directory refused the list again at 197 KB (its limit is 120 KB for the whole list), so the
 * limits below were lowered, directory-text.ts was added and directory.ts moved 56 tools out of the default.
 *
 * Nothing about calling a tool changes: handlers take the same arguments, and the api validates them. A named toolset
 * (`?toolsets=core`, `all`, ...) is served in full, as before.
 */
import { aiDisclosure } from './ai-disclosure.js';
import type { listedTool } from './annotations.js';
import { DIRECTORY_PROPERTY_TEXT, DIRECTORY_TOOL_TEXT } from './directory-text.js';

export const MAX_TOOL_DESCRIPTION = 420;
export const MAX_PROPERTY_DESCRIPTION = 120;
/** Schema levels kept below the tool's own input object (its properties are level 1). */
export const MAX_SCHEMA_LEVEL = 3;

type JsonSchema = Record<string, unknown>;

/** Keywords whose value is one schema. */
const CHILD_KEYS = new Set(['items', 'additionalProperties', 'not', 'if', 'then', 'else']);
/** Keywords whose value is a list of schemas. */
const LIST_KEYS = new Set(['anyOf', 'oneOf', 'allOf', 'prefixItems']);

/** `text` when it fits, else cut at the end of its last whole sentence within `max` (else at a word, with "..."). */
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (end >= max * 0.4) return head.slice(0, end + 1);
  const space = head.lastIndexOf(' ');
  return `${head.slice(0, space > 0 ? space : max).replace(/[\s,;:(-]+$/, '')}...`;
}

function isSchema(value: unknown): value is JsonSchema {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function compactSchema(schema: JsonSchema, level: number): JsonSchema {
  const atLimit = level >= MAX_SCHEMA_LEVEL;
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'description' && typeof value === 'string') {
      out[key] = clipText(value, MAX_PROPERTY_DESCRIPTION);
    } else if (key === 'properties' && isSchema(value)) {
      if (atLimit) continue;
      out[key] = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [name, isSchema(child) ? compactSchema(child, level + 1) : child]),
      );
    } else if (CHILD_KEYS.has(key) && isSchema(value)) {
      if (atLimit) continue;
      out[key] = compactSchema(value, level + 1);
    } else if (LIST_KEYS.has(key) && Array.isArray(value)) {
      if (atLimit) continue;
      out[key] = value.map((child) => (isSchema(child) ? compactSchema(child, level + 1) : child));
    } else if (key === 'required' && atLimit) {
      continue; // its properties are gone, so naming required ones would describe nothing
    } else {
      out[key] = value;
    }
  }
  if (atLimit && isSchema(schema.properties)) {
    const keys = `Keys: ${Object.keys(schema.properties).join(', ')}.`;
    out.description = typeof out.description === 'string' ? `${out.description} ${keys}` : keys;
  }
  return out;
}

/** A listed tool with its descriptions clipped and its input schema flattened below MAX_SCHEMA_LEVEL. */
export function compactListedTool(tool: ReturnType<typeof listedTool>): ReturnType<typeof listedTool> {
  const note = aiDisclosure(tool.name);
  // listedTool has already appended the note: take it off, clip what is left, and put it back whole.
  const full =
    note && tool.description.endsWith(note) ? tool.description.slice(0, -note.length).trimEnd() : tool.description;
  const base = DIRECTORY_TOOL_TEXT[tool.name] ?? full;
  const description = note ? `${clipText(base, MAX_TOOL_DESCRIPTION)} ${note}` : clipText(base, MAX_TOOL_DESCRIPTION);
  const schema = tool.inputSchema as unknown as JsonSchema;
  const properties = isSchema(schema.properties) ? schema.properties : {};
  const withShortText = {
    ...schema,
    properties: Object.fromEntries(
      Object.entries(properties).map(([name, child]) => {
        const text = DIRECTORY_PROPERTY_TEXT[`${tool.name}.${name}`];
        return [name, text && isSchema(child) ? { ...child, description: text } : child];
      }),
    ),
  };
  return {
    ...tool,
    description,
    inputSchema: compactSchema(withShortText, 0) as unknown as typeof tool.inputSchema,
  };
}
