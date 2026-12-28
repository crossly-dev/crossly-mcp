/**
 * The compact form of a listed tool: what the hosted endpoint serves for the default (`directory`) toolset.
 *
 * The same rules, limits and code as the seller server's packages/mcp/src/compact.ts. It is a copy, not an import:
 * this package is published on its own and builds outside the monorepo (tools/ci/check-standalone-packages.mjs), so
 * it cannot depend on @crossly/mcp. Change the two files together.
 *
 * Anthropic's Connectors Directory reads `tools/list` and refuses a server whose list is too large (listing text and
 * tool list together at most 250 KB, any one tool at most 100 KB) or whose schemas nest very deep. So the default is
 * served compact:
 *
 *   - a tool description longer than MAX_TOOL_DESCRIPTION, or a property description longer than
 *     MAX_PROPERTY_DESCRIPTION, is cut at the end of its last whole sentence (else at a word, with "...");
 *   - a schema below MAX_SCHEMA_LEVEL keeps its type and description but not its children; its description then
 *     names its keys, so the model still knows what the object takes.
 *
 * Nothing about calling a tool changes: handlers take the same arguments, and the api validates them. A named toolset
 * (`?toolsets=core`, `all`, ...) is served in full.
 */
import type { listedTool } from './annotations.js';

export const MAX_TOOL_DESCRIPTION = 600;
export const MAX_PROPERTY_DESCRIPTION = 200;
/** Schema levels kept below the tool's own input object (its properties are level 1). */
export const MAX_SCHEMA_LEVEL = 3;

type JsonSchema = Record<string, unknown>;

/** Keywords whose value is one schema. */
const CHILD_KEYS = new Set(['items', 'additionalProperties', 'not', 'if', 'then', 'else']);
/** Keywords whose value is a list of schemas. */
const LIST_KEYS = new Set(['anyOf', 'oneOf', 'allOf', 'prefixItems']);

/** `text` when it fits, else cut at the end of its last whole sentence within `max` (else at a word, with "..."). */
function clipText(text: string, max: number): string {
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
  return {
    ...tool,
    description: clipText(tool.description, MAX_TOOL_DESCRIPTION),
    inputSchema: compactSchema(tool.inputSchema as unknown as JsonSchema, 0) as unknown as typeof tool.inputSchema,
  };
}
