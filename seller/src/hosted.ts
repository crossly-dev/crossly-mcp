/**
 * The hosted MCP endpoint's protocol half: one Streamable HTTP POST (MCP 2025-06-18) in, one HTTP answer out.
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

import { runWithClient, type ToolClient, type ToolRequest } from './api.js';
import { createToolServer } from './server.js';
import { type SelectedToolset, selectTools, TOOLSET_NAMES, UnknownToolsetError } from './toolsets.js';

export type { ToolClient, ToolRequest };
export { DEFAULT_CORE, TOOLSET_NAMES } from './toolsets.js';
/** The token shapes the stdio server accepts in CROSSLY_PAT: the hosted endpoint accepts exactly these. */
export { isAcceptedSellerToken } from './token.js';

export interface HostedMcpRequest {
  /** The parsed JSON body of the POST. */
  body: unknown;
  /** The `toolsets` query parameter, verbatim. Absent: `directory` (the Connectors Directory-safe default). */
  toolsets?: string | null;
  /** The `MCP-Protocol-Version` header, when the client sent one. */
  protocolVersion?: string | null;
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

function instructionsFor(toolsets: SelectedToolset[]): string {
  const others = TOOLSET_NAMES.filter((t) => !toolsets.includes(t));
  return (
    `Crossly seller API tools, acting as the account that owns the bearer token (its scopes apply). ` +
    `Toolsets served: ${toolsets.join(', ')}.` +
    (toolsets.includes('directory')
      ? ' "directory" is a curated selection of listings, inventory, orders, offers, messages, sales and analytics.'
      : '') +
    (others.length
      ? ` More are available by reconnecting with ?toolsets=<names> on the server URL (comma-separated, or "all"): ${others.join(', ')}.`
      : '')
  );
}

/**
 * A revision this server knows, or a dated revision NEWER than the newest it knows. A client built for a later
 * revision (ChatGPT's scanner sends one, 2026-12-28) names it in MCP-Protocol-Version on every request; refusing it
 * failed the whole session. `initialize` still answers with the newest revision this server speaks, and tools/list
 * and tools/call have the same shape across revisions.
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
      `Unsupported MCP-Protocol-Version "${req.protocolVersion}". Supported: ${SUPPORTED_PROTOCOL_VERSIONS.join(', ')}.`,
    );
  }

  let selected: ReturnType<typeof selectTools>;
  try {
    selected = selectTools(req.toolsets, 'directory');
  } catch (err) {
    if (err instanceof UnknownToolsetError) return rpcError(400, INVALID_PARAMS, err.message);
    throw err;
  }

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
  const meta = { methods, tools, toolsets: selected.toolsets };

  if (!messages.some(isRequest)) return { status: 202, headers: {}, ...meta };

  // The default (the URL the Connectors Directory lists) is served compact so its list fits the directory's size limit.
  const compact = selected.toolsets.length === 1 && selected.toolsets[0] === 'directory';
  const server = createToolServer(selected.tools, instructionsFor(selected.toolsets), { compact });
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
