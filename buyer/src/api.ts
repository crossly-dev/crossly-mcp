/**
 * Thin facade over @crossly/buyer-sdk for the tool handlers.
 *
 * Tools call `apiGet` / `apiPost` / `apiDelete` with a raw path and let the
 * SDK own auth, timeouts, the error envelope and the Idempotency-Key header.
 *
 * ── WHY A BUYER TOKEN, NOT A PAT ─────────────────────────────────────
 * The seller MCP server reads `CROSSLY_PAT`. This one must not: a seller PAT
 * does not authenticate the Buyer API, and an agent handed the wrong kind gets
 * a 403 with nothing pointing at the cause. The env var is named differently
 * on purpose so the two servers can be configured side by side in one MCP host
 * without either quietly picking up the other's credential.
 *
 * ── WHICH CLIENT A TOOL USES ─────────────────────────────────────────
 *   1. the client in scope (runWithClient): the hosted endpoint
 *      (https://crossly.net/shop/mcp, hosted.ts) runs each request's tools as
 *      THAT caller, with their token, concurrently with other callers' requests;
 *   2. the one configureClient() supplied (@crossly/buyer-cli);
 *   3. one built from the environment (CROSSLY_BUYER_TOKEN): the stdio server.
 *
 * The SDK is loaded lazily and only for (3), exactly as the seller server does
 * (packages/mcp/src/api.ts): the hosted endpoint runs inside the Crossly api
 * from TypeScript source, where the SDK's dist/ does not exist, so nothing on
 * its path may import `@crossly/buyer-sdk` (not even for a type). Hence
 * ToolClient, the structural slice of CrosslyBuyerClient the tools use.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/** The request a tool makes: the SDK's `RequestOptions`, minus what tools never set. */
export interface ToolRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** Below the API base, e.g. `/v1/buyer/cart`. */
  path: string;
  query?: object;
  body?: unknown;
  idempotencyKey?: string;
}

/** What a tool needs from a client. `CrosslyBuyerClient` (@crossly/buyer-sdk) satisfies it. */
export interface ToolClient {
  http: { request<T>(opts: ToolRequest): Promise<T> };
}

interface SdkModule {
  createBuyerClient(config: { token: string; baseUrl?: string }): ToolClient;
  CrosslyBuyerConfigError: new (message: string) => Error;
}

// A variable specifier on purpose: TypeScript does not resolve it, so the hosted path's typecheck never needs the
// SDK's declarations (see the docblock). The stdio and CLI builds ship with the SDK as a dependency.
const SDK_SPECIFIER = '@crossly/buyer-sdk';

const scoped = new AsyncLocalStorage<ToolClient>();
let _client: ToolClient | null = null;

/**
 * Supply the client instead of building one from the environment.
 *
 * `@crossly/buyer-cli` drives this same registry so a command exists for every
 * tool without a second list. It cannot use the env-built client: a CLI
 * authenticates with a token from `crossly-buyer login` held in its own config.
 * Call before the first tool runs; the MCP server never calls it.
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
  const token = process.env.CROSSLY_BUYER_TOKEN;
  const baseUrl = process.env.CROSSLY_API_BASE_URL;
  const { createBuyerClient, CrosslyBuyerConfigError } = (await import(SDK_SPECIFIER)) as SdkModule;
  if (!token) {
    throw new CrosslyBuyerConfigError(
      'CROSSLY_BUYER_TOKEN is required. This is a BUYER OAuth token (an Atlas access token, a JWT) ' +
        'carrying buyer:* scopes — not a seller Personal Access Token. Obtain one by ' +
        'sending the shopper through the Crossly consent screen, then pass it via the ' +
        '`env` block of your MCP client config.',
    );
  }
  _client = createBuyerClient({ token, ...(baseUrl ? { baseUrl } : {}) });
  return _client;
}

/**
 * Fail fast at startup with a message the host's error popup can show, rather
 * than on the agent's first tool call where it reads as a broken tool.
 */
export async function requireToken(): Promise<void> {
  await getClient();
}

function clean(query?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!query) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export async function apiGet(path: string, query?: Record<string, unknown>): Promise<unknown> {
  return (await getClient()).http.request({ method: 'GET', path, query: clean(query) });
}

export async function apiPost(path: string, body?: unknown, idempotencyKey?: string): Promise<unknown> {
  return (await getClient()).http.request({ method: 'POST', path, body, idempotencyKey });
}

// The trailing optional arguments match the seller server's facade (packages/mcp/src/api.ts), so a tool
// moved here from there keeps its exact calls.
export async function apiPut(
  path: string,
  body?: unknown,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
): Promise<unknown> {
  return (await getClient()).http.request({ method: 'PUT', path, body, idempotencyKey, query: clean(query) });
}

export async function apiPatch(
  path: string,
  body?: unknown,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
): Promise<unknown> {
  return (await getClient()).http.request({ method: 'PATCH', path, body, idempotencyKey, query: clean(query) });
}

export async function apiDelete(
  path: string,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
  body?: unknown,
): Promise<unknown> {
  return (await getClient()).http.request({ method: 'DELETE', path, idempotencyKey, query: clean(query), body });
}
