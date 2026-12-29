/**
 * MCP revision 2026-07-28 on the hosted endpoint: no `initialize`, every request carries its own protocol version,
 * client info and client capabilities in `params._meta` (the "envelope"), and the server answers `server/discover`.
 *
 * hosted.ts sends a POST here when its body carries that envelope, and nowhere else: a request without it (every
 * client that connected before this revision) keeps the path it always had, untouched. Served by the v2 SDK
 * (`@modelcontextprotocol/server`), which owns the wire rules of the revision: header and body must agree
 * (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`; -32020), an unknown revision is refused with the list of
 * supported ones (-32022), an unknown method is a 404 with -32601, and every result carries `resultType` and the
 * server's identity.
 *
 * Stateless like the rest of the endpoint: one POST in, one JSON answer out. So the two long-lived streams of the
 * revision are not served (`subscriptions/listen`, and `events/stream` of the Events extension): they are answered
 * "method not found", and `server/discover` advertises no `listChanged`, which is what tells a client not to ask.
 * The Events extension's webhook delivery needs no stream: `events/subscribe` stores a subscription and the host
 * delivers to the client's URL (events-webhooks.ts).
 *
 * Tools are listed and run by the same code as the older revisions (annotations.ts, compact.ts, server.ts
 * `runToolCall`), so a tool's name, description, schema and annotations cannot differ between the two.
 */
import {
  type CacheHint,
  createMcpHandler,
  McpServer,
  PROTOCOL_VERSION_META_KEY,
  type ServerExtension,
} from '@modelcontextprotocol/server';
import { declaresTasksExtension, TasksExtension } from '@modelcontextprotocol/server/ext/tasks';

import { listedTool } from './annotations.js';
import { compactListedTool } from './compact.js';
import { eventsExtension } from './events.js';
import { installEventWebhooks } from './events-webhooks.js';
import { invokeTool, SERVER_NAME, SERVER_VERSION, toolResult } from './server.js';
import { skillsCatalog } from './skills.js';
import { type HostedKeyValueStore, JobTaskStore, TASK_POLL_INTERVAL_MS, TASK_TTL_MS, trackedJobs } from './tasks.js';
import type { ToolDef } from './tools/types.js';
import { listedViewResources, readViewResource } from './views.js';

/** The revisions this module serves. `server/discover` answers exactly these (`__tests__/modern.test.ts`). */
export const MODERN_PROTOCOL_VERSIONS: readonly string[] = ['2026-07-28'];

/** Methods of the revision that need a long-lived response stream, which a stateless JSON endpoint cannot hold. */
const STREAMING_METHODS: ReadonlySet<string> = new Set(['subscriptions/listen', 'events/stream']);

/**
 * The tool list, the views and `server/discover` change only with a deploy and are the same for every caller of one
 * URL (the toolsets are in the URL), so a client may keep them for five minutes and an intermediary may share them.
 */
const STATIC_HINT: CacheHint = { ttlMs: 300_000, cacheScope: 'public' };

/** What one POST brings to the server built for it. */
export interface ModernExchange {
  tools: readonly ToolDef[];
  instructions: string;
  /** List the tools in their compact form (the default toolset; compact.ts). */
  compact: boolean;
  /** The account the request acts as; null when nobody is signed in. A task is bound to it (tasks.ts). */
  principal?: string | null;
  /** Where task handles are kept. Absent: the Tasks extension is not served, and every tool answers plainly. */
  taskStore?: HostedKeyValueStore | null;
}

/** The revision a JSON-RPC message claims in its envelope, or null when it carries none (an older-revision message). */
export function envelopeVersion(message: unknown): string | null {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return null;
  const params = (message as { params?: unknown }).params;
  if (!params || typeof params !== 'object') return null;
  const meta = (params as { _meta?: unknown })._meta;
  if (!meta || typeof meta !== 'object') return null;
  const version = (meta as Record<string, unknown>)[PROTOCOL_VERSION_META_KEY];
  return typeof version === 'string' ? version : null;
}

/**
 * The server for one 2026-07-28 exchange: the same tools and views as server.ts, on the v2 SDK.
 *
 * `extensions`: the official extensions it serves. Each declares itself under `capabilities.extensions` of
 * `server/discover` (the only place the spec has for it) and adds its own methods.
 */
export function createModernServer(exchange: ModernExchange, extensions: readonly ServerExtension[] = []): McpServer {
  const { tools } = exchange;
  // Tasks (tasks.ts): served when the host supplied a store. Bound to the request's account, never to a client id.
  const principal = exchange.principal || undefined;
  const tasks = exchange.taskStore
    ? new TasksExtension(new JobTaskStore(exchange.taskStore), {
        defaultTtlMs: TASK_TTL_MS,
        defaultPollIntervalMs: TASK_POLL_INTERVAL_MS,
        principal: () => principal,
      })
    : null;
  const index = new Map<string, ToolDef>(tools.map((t) => [t.name, t]));
  const listed = exchange.compact ? (t: ToolDef) => compactListedTool(listedTool(t)) : listedTool;
  const mcp = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      // `listChanged: false` is explicit: the SDK would otherwise advertise true, and nothing here can notify.
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      instructions: exchange.instructions,
      // Events (events.ts): a new instance per exchange (it keeps nothing between requests). It serves poll;
      // webhook subscriptions are answered by events-webhooks.ts, below.
      extensions: [...extensions, ...(tasks ? [tasks] : []), eventsExtension(principal ?? null)],
      cacheHints: {
        'server/discover': STATIC_HINT,
        'tools/list': STATIC_HINT,
        'resources/list': STATIC_HINT,
        'resources/templates/list': STATIC_HINT,
        'resources/read': STATIC_HINT,
      },
    },
  );

  // Webhook delivery of those events (events-webhooks.ts): answered only where the host supplies a store and a sender.
  installEventWebhooks(mcp, principal ?? null);

  // Low-level handlers, as in server.ts: the tools carry their own JSON Schemas and the API validates the arguments.
  mcp.server.setRequestHandler('tools/list', async () => ({
    tools: tools.map(listed) as never,
  }));
  mcp.server.setRequestHandler('tools/call', async (request, ctx) => {
    const run = await invokeTool(index, request.params.name, request.params.arguments);
    if (!run.ok) return run.outcome;
    // A task only for a signed-in client that declared the extension ON THIS REQUEST, and only when the tool's
    // answer names a job to track. Everyone else gets the plain answer, as before.
    if (tasks && principal && declaresTasksExtension(ctx)) {
      const jobs = trackedJobs(request.params.name, run.value);
      if (jobs) {
        try {
          return await tasks.create(ctx, { context: { tool: request.params.name, jobs, started: run.value } });
        } catch {
          // The handle could not be stored. The job is running either way: answer plainly, with its job id.
        }
      }
    }
    return toolResult(run.value);
  });

  // The MCP Apps views (views.ts): the entries `resources/list` serves on the older revisions, field for field.
  for (const view of listedViewResources()) {
    const { uri, name, ...metadata } = view;
    mcp.registerResource(name, uri, metadata, async () => {
      const content = readViewResource(uri);
      return { contents: content ? [{ ...content }] : [] };
    });
  }
  return mcp;
}

/** The extensions every 2026-07-28 exchange serves. Skills (skills.ts): static files, loaded once per process. */
async function modernExtensions(): Promise<ServerExtension[]> {
  const skills = await skillsCatalog();
  return skills ? [skills] : [];
}

// The SDK hands the factory the Request it is serving; the exchange of that request is found by it.
const exchanges = new WeakMap<Request, ModernExchange>();

let handler: ReturnType<typeof createMcpHandler> | null = null;
function modernHandler(): ReturnType<typeof createMcpHandler> {
  handler ??= createMcpHandler(
    async (ctx) => {
      const exchange = ctx.requestInfo && exchanges.get(ctx.requestInfo);
      if (!exchange) throw new Error('modern MCP exchange not found for this request');
      return createModernServer(exchange, await modernExtensions());
    },
    {
      // Older-revision traffic never reaches this handler (hosted.ts routes it); if some did, refuse, not guess.
      legacy: 'reject',
      // One JSON answer, never a stream (see the docblock). Nothing here emits a notification before its result.
      responseMode: 'json',
      // The SDK's start-up note about `json` mode is known and intended: no console output from the api.
      logger: {},
    },
  );
  return handler;
}

export interface ModernPostInput extends ModernExchange {
  /** The parsed JSON body: one JSON-RPC request or notification carrying the envelope. */
  body: unknown;
  /** The request's `mcp-*` headers, lower-cased names (`mcp-protocol-version`, `mcp-method`, `mcp-name`, …). */
  headers: Readonly<Record<string, string>>;
}

export interface ModernPostOutput {
  status: number;
  /** Absent for an accepted notification (202). */
  body?: unknown;
}

const methodNotFound = (id: unknown): ModernPostOutput => ({
  status: 404,
  body: {
    jsonrpc: '2.0',
    id: typeof id === 'string' || typeof id === 'number' ? id : null,
    error: { code: -32601, message: 'Method not found' },
  },
});

/** Answer one 2026-07-28 POST. Client mistakes come back as the revision's JSON-RPC errors, never as a throw. */
export async function handleModernPost(input: ModernPostInput): Promise<ModernPostOutput> {
  const { method, id } = input.body as { method?: unknown; id?: unknown };
  if (typeof method === 'string' && STREAMING_METHODS.has(method)) return methodNotFound(id);

  const headers = new Headers({ 'content-type': 'application/json', accept: 'application/json' });
  for (const [name, value] of Object.entries(input.headers)) {
    try {
      headers.set(name, value);
    } catch {
      // A value no HTTP header can carry: left out, and the SDK refuses the request for the header it then misses.
    }
  }
  // The URL is never read by the SDK's serving path; the body is handed over parsed.
  const request = new Request('https://crossly.net/mcp', { method: 'POST', headers, body: '{}' });
  exchanges.set(request, {
    tools: input.tools,
    instructions: input.instructions,
    compact: input.compact,
    principal: input.principal ?? null,
    taskStore: input.taskStore ?? null,
  });
  const response = await modernHandler().fetch(request, { parsedBody: input.body });
  const text = await response.text();
  return { status: response.status, ...(text ? { body: JSON.parse(text) as unknown } : {}) };
}
