/**
 * A tool handler that is nothing but "call this v1 operation with the tool's arguments".
 *
 * The operation table (`@crossly/sdk/operations`, re-exported from src/generated/operations.ts) owns the
 * path template and which arguments go to the path, the query string or the body, the same rule the SDK
 * uses, so a tool built this way cannot shape a call differently from the SDK. Use it with the tool's
 * `operation` field:
 *
 *   { name: "quote_vault_markets_fee", operation: 'getVaultMarketFeeQuote', ...,
 *     handler: viaOperation('getVaultMarketFeeQuote') }
 *
 * `idempotencyKey` (IDEMPOTENCY_PROP) and, for `{ store: true }`, `storefrontId` (STOREFRONT_ID_PROP) are
 * taken out of the arguments and sent as headers.
 */
import { callOperation } from '../api.js';
import type { OperationId } from '../generated/operations.js';
import type { ToolDef } from './types.js';

export function viaOperation(operation: OperationId, opts: { store?: boolean } = {}): ToolDef['handler'] {
  // async: a missing path parameter (buildOperationRequest throws) is a rejected call, like an API error.
  return async (args) => {
    const { idempotencyKey, storefrontId, ...rest } = args ?? {};
    const headers = {
      idempotencyKey: typeof idempotencyKey === 'string' && idempotencyKey ? idempotencyKey : undefined,
      storefrontId: opts.store && typeof storefrontId === 'string' && storefrontId ? storefrontId : undefined,
    };
    const callArgs = opts.store || storefrontId === undefined ? rest : { ...rest, storefrontId };
    return callOperation(operation, callArgs, headers);
  };
}
