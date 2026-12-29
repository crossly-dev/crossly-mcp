/**
 * The hosted MCP endpoint's protocol half: one Streamable HTTP POST in, one HTTP answer out.
 *
 * ── TWO PROTOCOL ERAS, ONE ENDPOINT ──────────────────────────────────
 * A POST is served by what its BODY says, never by a header alone:
 *   - no envelope (`initialize`, then bare `tools/list`, `tools/call`, …: revisions 2025-03-26 to 2025-11-25, and
 *     every client that connected before 2026-07-28 existed): the path below, on the v1 SDK, exactly as it always
 *     answered. `__tests__/hosted.test.ts` and `hosted-eras.test.ts` hold those answers.
 *   - the per-request envelope of revision 2026-07-28 (`params._meta["io.modelcontextprotocol/protocolVersion"]`):
 *     modern.ts, on the v2 SDK. No `initialize`; `server/discover` instead.
 * Tools, views and instructions are the same in both.
 *
 * The Crossly api serves it at https://crossly.net/mcp (packages/api-v1 routes/mcp.ts owns auth, rate limits and
 * logging, and hands each tool request to its own /api/v1 in-process). This module is framework-free: it takes the
 * parsed body and a ToolClient that acts as the caller, and returns status + headers + body.
 *
 * ── STATELESS ON PURPOSE ─────────────────────────────────────────────
 * Production runs two api containers with no session affinity, so no request may depend on an earlier one. Every
 * POST builds a fresh server (server.ts, the same factory the stdio binary uses) over the chosen toolsets, answers
 * the JSON-RPC messages in it as a single JSON response (the spec's `application/json` option), and drops it:
 *   - no `Mcp-Session-Id` is issued, so DELETE has nothing to end and GET has no stream to resume: both 405;
 *   - the server never sends requests of its own (sampling, elicitation) and its notifications are dropped.
 * Tools are plain request/response calls, so nothing is lost. The MCP Apps views (views.ts) are plain reads too:
 * `resources/list` and `resources/read` of a `ui://` view are static and need no session.
 *
 * Imported by the api from SOURCE (package export `./hosted`, workspace-only: the public mirror drops it), so it
 * must not import `@crossly/sdk` (api.ts explains why).
 */
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import {
  type JSONRPCMessage,
  JSONRPCMessageSchema,
  LATEST_PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from '@modelcontextprotocol/sdk/types.js';

import { aiServerNote } from './ai-disclosure.js';
import { runWithClient, type ToolClient, type ToolRequest } from './api.js';
import { envelopeVersion, handleModernPost, MODERN_PROTOCOL_VERSIONS } from './modern.js';
import { createToolServer } from './server.js';
import type { HostedKeyValueStore } from './tasks.js';
import { type SelectedToolset, selectTools, TOOLSET_NAMES, UnknownToolsetError } from './toolsets.js';

export type { HostedKeyValueStore, ToolClient, ToolRequest };
export { DEFAULT_CORE, TOOLSET_NAMES } from './toolsets.js';
/** The token shapes the stdio server accepts in CROSSLY_PAT: the hosted endpoint accepts exactly these. */
export { isAcceptedSellerToken } from './token.js';

/** Every protocol revision the hosted endpoint serves, newest first (the server card lists them). */
export const HOSTED_PROTOCOL_VERSIONS: readonly string[] = [
  ...MODERN_PROTOCOL_VERSIONS,
  ...SUPPORTED_PROTOCOL_VERSIONS,
];

export interface HostedMcpRequest {
  /** The parsed JSON body of the POST. */
  body: unknown;
  /** The `toolsets` query parameter, verbatim. Absent: `directory` (the Connectors Directory-safe default). */
  toolsets?: string | null;
  /** The `MCP-Protocol-Version` header, when the client sent one. */
  protocolVersion?: string | null;
  /**
   * The request's `mcp-*` headers, names lower-cased (`mcp-protocol-version`, `mcp-method`, `mcp-name`,
   * `mcp-param-*`). Revision 2026-07-28 requires them to agree with the body; older revisions never read them.
   * Absent: `protocolVersion` stands in for `mcp-protocol-version`.
   */
  mcpHeaders?: Readonly<Record<string, string>> | null;
  /**
   * Who the request acts as (the account id), or null/absent when nobody is signed in. Never sent anywhere: it is
   * what a handle given out by one request is bound to, so only the same account can use it on a later one.
   */
  principal?: string | null;
  /**
   * A shared key-value store with expiry (Redis in the api: both containers must read what either wrote). With it,
   * revision 2026-07-28 clients are offered the Tasks extension (tasks.ts). Absent: no tasks, plain answers.
   */
  taskStore?: HostedKeyValueStore | null;
  /** Acts as the caller: every tool call this request makes goes through it. */
  client: ToolClient;
}

export interface HostedMcpResponse {
  status: number;
  headers: Record<string, string>;
  /** Absent for a 202 (only notifications or responses were posted). */
  body?: unknown;
  /** For the caller's log line: the JSON-RPC methods posted, and the tools called. */
  methods: string[];
  tools: string[];
  toolsets: SelectedToolset[];
  /** Which path answered: `modern` for a 2026-07-28 envelope request, `legacy` for everything else. */
  era: 'legacy' | 'modern';
}

const JSON_HEADERS = { 'content-type': 'application/json' };

/** JSON-RPC error codes (the spec's, plus MCP's use of -32600 for a bad transport-level request). */
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const INVALID_PARAMS = -32602;

function rpcError(
  status: number,
  code: number,
  message: string,
  extra: Partial<HostedMcpResponse> = {},
): HostedMcpResponse {
  return {
    status,
    headers: JSON_HEADERS,
    body: { jsonrpc: '2.0', id: null, error: { code, message } },
    methods: [],
    tools: [],
    toolsets: [],
    era: 'legacy',
    ...extra,
  };
}

const isRequest = (m: JSONRPCMessage): m is JSONRPCMessage & { id: string | number; method: string } =>
  'method' in m && 'id' in m;

/** A transport for exactly one HTTP exchange: deliver the posted messages, collect the server's answers to them. */
class OneExchangeTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;
  private readonly pending = new Map<string | number, (m: JSONRPCMessage) => void>();

  async start(): Promise<void> {}

  async close(): Promise<void> {
    this.onclose?.();
  }

  async send(message: JSONRPCMessage): Promise<void> {
    // Only answers to the posted requests leave; server notifications and server-initiated requests are dropped
    // (see the docblock: a stateless exchange has nowhere to deliver them).
    if (('result' in message || 'error' in message) && 'id' in message && message.id !== null) {
      const resolve = this.pending.get(message.id as string | number);
      if (resolve) {
        this.pending.delete(message.id as string | number);
        resolve(message);
      }
    }
  }

  /** Hand every message to the server; resolves with the responses to the requests among them, in order. */
  exchange(messages: JSONRPCMessage[]): Promise<JSONRPCMessage[]> {
    const answers = messages
      .filter(isRequest)
      .map((m) => new Promise<JSONRPCMessage>((resolve) => this.pending.set(m.id, resolve)));
    for (const m of messages) this.onmessage?.(m);
    return Promise.all(answers);
  }
}

/**
 * What a client is told at `initialize` / `server/discover`. Kept short (directory-size.test.ts): the directories
 * read it, and a model reads it on every connection. It names the tools that send something to an outside AI model
 * and who runs that model (ai-disclosure.ts): a directory requirement.
 */
function instructionsFor({ toolsets, tools }: ReturnType<typeof selectTools>): string {
  const ai = aiServerNote(tools.map((t) => t.name));
  const others = TOOLSET_NAMES.filter((t) => !toolsets.includes(t));
  return (
    `Crossly seller API tools, acting as the account that owns the bearer token (its scopes apply). ` +
    `Toolsets served: ${toolsets.join(', ')}.` +
    (toolsets.includes('directory')
      ? ' "directory" is a curated selection of listings, inventory, orders, offers, messages, sales and analytics.'
      : '') +
    (others.length
      ? ` More are available by reconnecting with ?toolsets=<names> on the server URL (comma-separated, or "all"): ${others.join(', ')}.`
      : '') +
    (ai ? ` ${ai}` : '')
  );
}

/**
 * A revision this server knows, or a dated revision NEWER than the newest it knows. A client built for a later
 * revision (ChatGPT's scanner sends one, 2026-12-28) names it in MCP-Protocol-Version on every request; refusing it
 * failed the whole session. `initialize` still answers with the newest revision this server speaks, and tools/list
 * and tools/call have the same shape across revisions. This is about the header on a request WITHOUT the 2026-07-28
 * envelope (2026-07-28 itself included): such a request is an older-revision one whatever its header says. A request
 * with the envelope never gets here; modern.ts answers a revision it does not serve with the spec's -32022.
 */
function protocolVersionAccepted(version: string): boolean {
  if (SUPPORTED_PROTOCOL_VERSIONS.includes(version)) return true;
  return /^\d{4}-\d{2}-\d{2}$/.test(version) && version > LATEST_PROTOCOL_VERSION;
}

/** Answer one POST to the hosted endpoint. Never throws for a client mistake: those are JSON-RPC errors. */
export async function handleHostedMcpPost(req: HostedMcpRequest): Promise<HostedMcpResponse> {
  if (req.protocolVersion && !protocolVersionAccepted(req.protocolVersion)) {
    return rpcError(
      400,
      INVALID_REQUEST,
      `Unsupported MCP-Protocol-Version "${req.protocolVersion}". Supported: ${HOSTED_PROTOCOL_VERSIONS.join(', ')}.`,
    );
  }

  let selected: ReturnType<typeof selectTools>;
  try {
    selected = selectTools(req.toolsets, 'directory');
  } catch (err) {
    if (err instanceof UnknownToolsetError) return rpcError(400, INVALID_PARAMS, err.message);
    throw err;
  }

  if (envelopeVersion(req.body) !== null) return modernPost(req, selected);
  // The 2026-07-28 revision has no batches, and one answered by the older path would come back in the wrong shape.
  if (Array.isArray(req.body) && req.body.some((m) => envelopeVersion(m) !== null)) {
    return rpcError(
      400,
      INVALID_REQUEST,
      'JSON-RPC batches may not contain requests for protocol revision 2026-07-28.',
    );
  }
  return legacyPost(req, selected);
}

/** The tool list of the default URL (the one the Connectors Directory lists) is served compact, to fit its size limit. */
const isCompact = (toolsets: SelectedToolset[]): boolean => toolsets.length === 1 && toolsets[0] === 'directory';

/** A request carrying the 2026-07-28 envelope: modern.ts answers it. */
async function modernPost(req: HostedMcpRequest, selected: ReturnType<typeof selectTools>): Promise<HostedMcpResponse> {
  const message = req.body as { method?: unknown; params?: { name?: unknown } };
  const method = typeof message.method === 'string' ? message.method : null;
  const headers: Record<string, string> = { ...(req.mcpHeaders ?? {}) };
  if (req.protocolVersion && !headers['mcp-protocol-version']) headers['mcp-protocol-version'] = req.protocolVersion;
  const out = await runWithClient(req.client, () =>
    handleModernPost({
      body: req.body,
      headers,
      tools: selected.tools,
      instructions: instructionsFor(selected),
      compact: isCompact(selected.toolsets),
      principal: req.principal ?? null,
      taskStore: req.taskStore ?? null,
    }),
  );
  return {
    status: out.status,
    headers: out.body === undefined ? {} : JSON_HEADERS,
    ...(out.body === undefined ? {} : { body: out.body }),
    methods: method ? [method] : [],
    tools: method === 'tools/call' && typeof message.params?.name === 'string' ? [message.params.name] : [],
    toolsets: selected.toolsets,
    era: 'modern',
  };
}

/** Every request without the envelope: revisions 2025-03-26 to 2025-11-25, answered as they always were. */
async function legacyPost(req: HostedMcpRequest, selected: ReturnType<typeof selectTools>): Promise<HostedMcpResponse> {
  const raw = Array.isArray(req.body) ? req.body : [req.body];
  if (raw.length === 0) return rpcError(400, INVALID_REQUEST, 'Empty JSON-RPC batch.');
  const messages: JSONRPCMessage[] = [];
  for (const item of raw) {
    const parsed = JSONRPCMessageSchema.safeParse(item);
    if (!parsed.success) {
      return rpcError(
        400,
        item === undefined || item === null ? PARSE_ERROR : INVALID_REQUEST,
        'The body is not a JSON-RPC 2.0 message.',
      );
    }
    messages.push(parsed.data);
  }

  const methods = messages.flatMap((m) => ('method' in m ? [m.method] : []));
  const tools = messages.flatMap((m) =>
    'method' in m && m.method === 'tools/call' && typeof (m.params as { name?: unknown } | undefined)?.name === 'string'
      ? [(m.params as { name: string }).name]
      : [],
  );
  const meta = { methods, tools, toolsets: selected.toolsets, era: 'legacy' as const };

  if (!messages.some(isRequest)) return { status: 202, headers: {}, ...meta };

  const compact = isCompact(selected.toolsets);
  const server = createToolServer(selected.tools, instructionsFor(selected), { compact });
  const transport = new OneExchangeTransport();
  await server.connect(transport);
  try {
    const answers = await runWithClient(req.client, () => transport.exchange(messages));
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: Array.isArray(req.body) ? answers : answers[0],
      ...meta,
    };
  } finally {
    await server.close();
  }
}
