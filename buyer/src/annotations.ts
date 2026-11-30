/**
 * MCP tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`), derived from the HTTP method each tool
 * calls, so a client (Claude Desktop, Cursor, Hermes...) can run reads without a confirmation prompt and warn before
 * a delete.
 *
 * The method comes from the HTTP calls its handler makes (`apiGet` / `storeGet` / `apiPost` / `storeSend('DELETE', ...)` ...),
 * read from the handler's source text: one kind of call only, or the tool gets no annotation.
 * A tool whose method cannot be told (it calls a helper, or both reads and writes) gets none, which MCP clients
 * treat as "may write": the safe default. `__tests__/annotations.test.ts` keeps the derivation honest.
 */
import type { ToolDef } from './tools/types.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
}

// `\)?` after the name: a transformed module calls an import as `(0, __vi_import_0__.apiGet)(...)` (vitest, bundlers).
const CALL_PATTERNS: Array<[HttpMethod, RegExp]> = [
  ['GET', /\b(?:apiGet|storeGet)\)?\s*(?:<[^>]*>)?\s*\(|['"]GET['"]/g],
  ['POST', /\bapiPost\)?\s*(?:<[^>]*>)?\s*\(|['"]POST['"]/g],
  ['PUT', /\bapiPut\)?\s*(?:<[^>]*>)?\s*\(|['"]PUT['"]/g],
  ['PATCH', /\bapiPatch\)?\s*(?:<[^>]*>)?\s*\(|['"]PATCH['"]/g],
  ['DELETE', /\bapiDelete\)?\s*(?:<[^>]*>)?\s*\(|['"]DELETE['"]/g],
];

/** The one HTTP method a handler's source calls, or null when it calls none it can see, or more than one kind. */
export function methodFromSource(source: string): HttpMethod | null {
  const found = new Set<HttpMethod>();
  for (const [method, re] of CALL_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(source)) found.add(method);
  }
  return found.size === 1 ? [...found][0]! : null;
}

export function toolMethod(tool: Pick<ToolDef, 'handler'>): HttpMethod | null {
  return methodFromSource(tool.handler.toString());
}

/** The annotations a method implies. GET reads; DELETE destroys (and repeats harmlessly); PUT repeats harmlessly. */
export function annotationsForMethod(method: HttpMethod | null): ToolAnnotations | undefined {
  switch (method) {
    case 'GET':
      return { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
    case 'DELETE':
      return { readOnlyHint: false, destructiveHint: true, idempotentHint: true };
    case 'PUT':
      return { readOnlyHint: false, idempotentHint: true };
    case 'POST':
    case 'PATCH':
      return { readOnlyHint: false };
    default:
      return undefined;
  }
}

export function toolAnnotations(tool: Pick<ToolDef, 'handler'>): ToolAnnotations | undefined {
  return annotationsForMethod(toolMethod(tool));
}

/** A tool as `tools/list` serves it. */
export function listedTool(tool: ToolDef) {
  const annotations = toolAnnotations(tool);
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...(annotations ? { annotations } : {}),
  };
}
