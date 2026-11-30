/**
 * Thin facade over @crossly/sdk for the tool handlers.
 *
 * Every tool calls one of `apiGet` / `apiPost` / `apiPatch` / `apiDelete`
 * with a raw path; we delegate to the SDK's escape-hatch `raw.request` so
 * the SDK owns auth, timeouts, fetch impl, error envelope, and the
 * `Idempotency-Key` header. Tool files don't need to know.
 *
 * Re-exporting these wrapper functions instead of asking each tool to talk
 * directly to the SDK keeps the diff minimal — adding/removing endpoints
 * doesn't ripple through.
 *
 * ── WHICH CLIENT A TOOL USES ─────────────────────────────────────────
 *   1. the client in scope (runWithClient): the hosted endpoint
 *      (https://crossly.net/mcp, hosted.ts) runs each request's tools as THAT
 *      caller, with their token, concurrently with other callers' requests;
 *   2. the one configureClient() supplied (@crossly/cli);
 *   3. one built from the environment (CROSSLY_PAT, …): the stdio server.
 *
 * The SDK is loaded lazily and only for (3). The hosted endpoint runs inside
 * the Crossly api from TypeScript source, where the SDK's dist/ does not
 * exist, so nothing on its path may import `@crossly/sdk` (not even for a
 * type: that would make the api's typecheck depend on an SDK build). Hence
 * ToolClient, the structural slice of CrosslyClient the tools use.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { OperationId } from './generated/operations.js';
import { isAcceptedSellerToken, SELLER_TOKEN_REQUIRED } from './token.js';

/** The request a tool makes: the SDK's `RequestOptions`, minus what tools never set. */
export interface ToolRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** Below the API base, e.g. `/v1/listings`. */
  path: string;
  query?: object;
  body?: unknown;
  idempotencyKey?: string;
  /** Sent as `X-Storefront-Id`. */
  storefrontId?: string;
}

/** What a tool needs from a client. `CrosslyClient` (@crossly/sdk) satisfies it. */
export interface ToolClient {
  raw: { request<T>(opts: ToolRequest): Promise<T> };
}

interface SdkModule {
  createClient(config: { pat: string; baseUrl?: string; userAgent?: string; storefrontId?: string }): ToolClient;
  CrosslyConfigError: new (message: string) => Error;
}

// A variable specifier on purpose: TypeScript does not resolve it, so the hosted path's typecheck never needs the
// SDK's declarations (see the docblock). The stdio and CLI builds ship with the SDK as a dependency.
const SDK_SPECIFIER = '@crossly/sdk';
// The same for the operation table (callOperation), which src/generated/operations.ts re-exports from the SDK.
const OPERATIONS_SPECIFIER = '@crossly/sdk/operations';

interface OperationsModule {
  OPERATIONS: Record<OperationId, unknown>;
  buildOperationRequest(
    op: unknown,
    args: Record<string, unknown>,
  ): { method: ToolRequest['method']; path: string; query?: Record<string, unknown>; body?: Record<string, unknown> };
}

const scoped = new AsyncLocalStorage<ToolClient>();
let _client: ToolClient | null = null;

/**
 * Supply the client instead of building one from the environment.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────
 * The tool registry in `tools/` is the only complete, machine-readable
 * description of this API — name, description, JSON Schema and handler for
 * every endpoint. `@crossly/cli` drives the SAME registry so that a command
 * exists for every tool without anyone maintaining a second list.
 *
 * It cannot use the env-built client: a CLI authenticates with a token from
 * `crossly login` held in its own config, against whichever base URL that
 * session was for. Before this, the only way in was to mutate
 * `process.env.CROSSLY_PAT` at startup and hope nothing else read it.
 *
 * Call before the first tool runs. The MCP server itself never calls this and
 * keeps the env path unchanged.
 */
export function configureClient(client: ToolClient): void {
  _client = client;
}

/**
 * Run `fn` (and every tool call it makes, however deep) against `client`. Scoped per async context, so concurrent
 * callers of the hosted endpoint never see each other's client.
 */
export function runWithClient<T>(client: ToolClient, fn: () => T): T {
  return scoped.run(client, fn);
}

async function getClient(): Promise<ToolClient> {
  const inScope = scoped.getStore();
  if (inScope) return inScope;
  if (_client) return _client;
  const PAT = process.env.CROSSLY_PAT;
  const { createClient, CrosslyConfigError } = (await import(SDK_SPECIFIER)) as SdkModule;
  // PAT / Atlas API key, legacy OAuth token, or an Atlas access token (token.ts).
  if (!isAcceptedSellerToken(PAT)) throw new CrosslyConfigError(SELLER_TOKEN_REQUIRED);
  _client = createClient({
    pat: PAT,
    baseUrl: process.env.CROSSLY_API_BASE_URL,
    userAgent: '@crossly/mcp/0.2.0',
    // Optional: the store store-scoped tools act on when a call names none (`X-Storefront-Id`); unset = the default store.
    storefrontId: process.env.CROSSLY_STOREFRONT_ID || undefined,
  });
  return _client;
}

export async function requirePat(): Promise<string> {
  // Forces a config check at startup so the host's error popup is useful
  // before any tool call runs.
  await getClient();
  return process.env.CROSSLY_PAT!;
}

export async function apiGet<T = unknown>(path: string, query?: Record<string, unknown>): Promise<T> {
  return (await getClient()).raw.request<T>({ method: 'GET', path, query });
}

export async function apiPost<T = unknown>(path: string, body: unknown, idempotencyKey?: string): Promise<T> {
  return (await getClient()).raw.request<T>({ method: 'POST', path, body, idempotencyKey });
}

export async function apiPatch<T = unknown>(
  path: string,
  body: unknown,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
): Promise<T> {
  return (await getClient()).raw.request<T>({ method: 'PATCH', path, body, idempotencyKey, query });
}

export async function apiPut<T = unknown>(
  path: string,
  body: unknown,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
): Promise<T> {
  return (await getClient()).raw.request<T>({ method: 'PUT', path, body, idempotencyKey, query });
}

/**
 * `body` is last and optional because a DELETE with a payload is
 * unusual — but the DAO's withdraw-your-draft endpoint needs one: the
 * subject withdrawing has to be named, and naming it in the query string
 * would put an identity in access logs and proxy caches.
 */
export async function apiDelete<T = unknown>(
  path: string,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
  body?: unknown,
): Promise<T> {
  return (await getClient()).raw.request<T>({ method: 'DELETE', path, query, idempotencyKey, body });
}

/**
 * Store-scoped tools (Vault, Funding, Payouts, World, selling wallets, and the
 * other per-store tools): the optional `storefrontId` argument names the store
 * and travels as `X-Storefront-Id`, never in the query or body. Omitted: the
 * client's store (CROSSLY_STOREFRONT_ID), else the account's default store.
 */
export const STOREFRONT_ID_PROP = {
  storefrontId: {
    type: 'string',
    description:
      "Which of the seller's storefronts this acts on (a store id from list_stores). " +
      'Omit for the default store. A store that is not theirs is a 404.',
  },
} as const;

/** Split `storefrontId` off a tool's args. */
export function storeArgs(args: Record<string, unknown> | undefined): {
  storefrontId?: string;
  rest: Record<string, unknown>;
} {
  const { storefrontId, ...rest } = args ?? {};
  return { storefrontId: typeof storefrontId === 'string' && storefrontId ? storefrontId : undefined, rest };
}

export async function storeGet<T = unknown>(path: string, args?: Record<string, unknown>): Promise<T> {
  const { storefrontId, rest } = storeArgs(args);
  return (await getClient()).raw.request<T>({ method: 'GET', path, query: rest, storefrontId });
}

/**
 * Call one v1 operation by its operationId: the generated operation table and `buildOperationRequest`
 * (`@crossly/sdk/operations`) decide the path and which arguments go to the query string or the body, so
 * the SDK and the tools shape a call the same way. `idempotencyKey` and `storefrontId` are headers, never
 * arguments: pass them in `opts`.
 *
 * The table is loaded lazily, like the SDK itself (see the docblock): a static import would put
 * `@crossly/sdk/operations` (dist only) on the hosted endpoint's load path inside the api.
 */
export async function callOperation<T = unknown>(
  operation: OperationId,
  args?: Record<string, unknown>,
  opts: { idempotencyKey?: string; storefrontId?: string } = {},
): Promise<T> {
  const { buildOperationRequest, OPERATIONS } = (await import(OPERATIONS_SPECIFIER)) as OperationsModule;
  const { method, path, query, body } = buildOperationRequest(OPERATIONS[operation], args ?? {});
  // A body-less DELETE stays body-less (apiDelete / storeSend send none either).
  const sendBody = body && (method !== 'DELETE' || Object.keys(body).length > 0) ? body : undefined;
  return (await getClient()).raw.request<T>({
    method,
    path,
    query,
    body: sendBody,
    idempotencyKey: opts.idempotencyKey,
    storefrontId: opts.storefrontId,
  });
}

export async function storeSend<T = unknown>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  args?: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<T> {
  const { storefrontId, rest } = storeArgs(args);
  const body = method === 'DELETE' && Object.keys(rest).length === 0 ? undefined : rest;
  return (await getClient()).raw.request<T>({ method, path, body, idempotencyKey, storefrontId });
}
