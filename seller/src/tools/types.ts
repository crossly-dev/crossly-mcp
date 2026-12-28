/**
 * Shared shape for every MCP tool definition in this server.
 *
 * `inputSchema` is a plain JSON Schema object the MCP runtime forwards
 * verbatim to the agent — keep it minimal and self-describing.
 * `handler` returns anything JSON-serializable; we wrap it as a text
 * content block at the call site.
 */
import type { OperationId } from '../generated/operations.js';
import type { ToolView } from '../view-meta.js';

export interface ToolDef {
  name: string;
  /**
   * The human label `tools/list` serves as the tool's `title`. Optional: annotations.ts derives one from `name`
   * (`bulk_delist_listings` → "Bulk delist listings"); set it only when that reads badly.
   */
  title?: string;
  description: string;
  /**
   * The v1 operation this tool wraps (its operationId in the published OpenAPI, a key of
   * `OPERATIONS` / `INPUT_SCHEMAS` in src/generated/). `__tests__/operation-agreement.test.ts` checks
   * that the handler really calls it and that `inputSchema` agrees with the route's schema.
   */
  operation?: OperationId;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
  handler: (args: Record<string, unknown>) => Promise<unknown>;
  /**
   * The interactive view (MCP Apps) a host may render beside this tool's result: `tools/list` then carries
   * `_meta.ui.resourceUri` for it (view-meta.ts) and the server serves the view as a `ui://` resource (views.ts).
   * The view reads the result this handler returns, so only set it on a tool whose result shape the view knows.
   */
  view?: ToolView;
}

/** Common pagination block — reused so every list tool exposes it the same way. */
export const PAGINATION_PROPS = {
  page: {
    type: 'integer',
    minimum: 1,
    default: 1,
    description: '1-indexed page number. Increment to walk the next page of results.',
  },
  limit: {
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 25,
    description: 'Items per page (1-100). Default 25.',
  },
} as const;

/** Idempotency arg — mention this on every mutation. */
export const IDEMPOTENCY_PROP = {
  idempotencyKey: {
    type: 'string',
    description:
      'Optional unique key (e.g. a UUID or stable hash of the action). If the same key is replayed within 24h the server returns the original response instead of re-executing — pass one whenever you might retry on a transient error.',
  },
} as const;
