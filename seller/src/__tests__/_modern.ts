/** Test helpers: a revision 2026-07-28 request to the hosted endpoint (envelope in the body, mirrored headers). */
import type { ToolClient, ToolRequest } from '../api.js';
import { handleHostedMcpPost, type HostedMcpRequest } from '../hosted.js';

export const MODERN = '2026-07-28';

/** The per-request envelope: protocol version, client info and the client's capabilities (its extensions). */
export function envelope(extensions?: Record<string, unknown>, version: string = MODERN): Record<string, unknown> {
  return {
    'io.modelcontextprotocol/protocolVersion': version,
    'io.modelcontextprotocol/clientInfo': { name: 'vitest', version: '1' },
    'io.modelcontextprotocol/clientCapabilities': extensions ? { extensions } : {},
  };
}

export function recordingClient(label: string, respond?: (opts: ToolRequest) => unknown, delayMs = 0) {
  const calls: ToolRequest[] = [];
  const client: ToolClient = {
    raw: {
      request: async <T>(opts: ToolRequest): Promise<T> => {
        calls.push(opts);
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        return (respond ? respond(opts) : { who: label, path: opts.path }) as T;
      },
    },
  };
  return { client, calls };
}

export interface ModernCall {
  /** `params.name` / `params.uri` mirrored into `Mcp-Name` (tools/call, resources/read, and a task's id). */
  name?: string;
  /** The extensions the client declares on this request. */
  extensions?: Record<string, unknown>;
  version?: string;
  /** Replace the mirrored headers altogether. */
  headers?: Record<string, string>;
  toolsets?: string;
  client?: ToolClient;
  principal?: string | null;
}

/** POST one 2026-07-28 request and return the hosted answer. */
export async function modern(method: string, params: Record<string, unknown> = {}, call: ModernCall = {}) {
  const version = call.version ?? MODERN;
  const request: HostedMcpRequest = {
    client: call.client ?? recordingClient('anyone').client,
    toolsets: call.toolsets ?? null,
    body: { jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: envelope(call.extensions, version) } },
    mcpHeaders: call.headers ?? {
      'mcp-protocol-version': version,
      'mcp-method': method,
      ...(call.name ? { 'mcp-name': call.name } : {}),
    },
    ...(call.principal !== undefined ? { principal: call.principal } : {}),
  };
  return handleHostedMcpPost(request);
}

export const resultOf = <T>(out: { body?: unknown }): T => (out.body as { result: T }).result;
export const errorOf = (out: { body?: unknown }) =>
  (out.body as { error: { code: number; message: string; data?: unknown } }).error;
