/**
 * The older revisions (2025-03-26, 2025-06-18, 2025-11-25) after 2026-07-28 arrived: every request shape a client
 * sends today is answered with exactly the bytes it was answered with before. Each answer is compared, as its JSON
 * text, with one built here from the same parts (so a key added, removed or moved by the newer revision's code path
 * fails), and none may carry a field of the newer revision.
 */
import { describe, expect, it } from 'vitest';

import { listedTool } from '../annotations.js';
import { compactListedTool } from '../compact.js';
import { handleHostedMcpPost } from '../hosted.js';
import { SERVER_NAME, SERVER_VERSION } from '../server.js';
import { selectTools } from '../toolsets.js';
import { listedViewResources } from '../views.js';
import { envelope, recordingClient } from './_modern.js';

const { client } = recordingClient('a');
const post = (body: unknown, extra: { protocolVersion?: string; toolsets?: string } = {}) =>
  handleHostedMcpPost({ client, body, ...extra });
const text = (out: { body?: unknown }) => JSON.stringify(out.body);

const INSTRUCTIONS =
  'Crossly seller API tools, acting as the account that owns the bearer token (its scopes apply). ' +
  'Toolsets served: directory. "directory" is a curated selection of listings, inventory, orders, offers, messages, ' +
  'sales and analytics. More are available by reconnecting with ?toolsets=<names> on the server URL ' +
  '(comma-separated, or "all"): listings, inventory, orders, marketplaces, messaging, analytics, automation, ' +
  'account, storefront, ads, money, wholesale, buyer, world, tcg, vault-markets, web3. ' +
  // The AI disclosure the directories require (ai-disclosure.ts), added 2026-12-28.
  'AI models: magic_scan, magic_synthesize, listing_magic_fill, inbox_ai_suggest, import_listing_by_url, ' +
  'start_import, crosspost_listing, update_listing send part of the request to an AI model run by the AI provider ' +
  "set for the seller's account, by the seller or by the partner that manages it (OpenAI," +
  ' Anthropic, Google, Groq, OpenRouter, xAI, Together AI or ' +
  'their own endpoint); with none set, no outside AI model is used. Each of these tools says what it sends.';

const initialize = (protocolVersion: string, clientName = 'openai-mcp') => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion, capabilities: {}, clientInfo: { name: clientName, version: '1.0.0' } },
});

const initializeAnswer = (protocolVersion: string) =>
  JSON.stringify({
    result: {
      protocolVersion,
      capabilities: { tools: {}, resources: {} },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      instructions: INSTRUCTIONS,
    },
    jsonrpc: '2.0',
    id: 1,
  });

/** Fields only revision 2026-07-28 answers carry. */
const MODERN_ONLY = ['"resultType"', '"ttlMs"', '"cacheScope"', 'io.modelcontextprotocol/', '"extensions"'];

describe('older revisions stay byte-identical', () => {
  it('initialize: the requested revision back, the same capabilities, nothing of the newer revision', async () => {
    for (const version of ['2025-03-26', '2025-06-18', '2025-11-25']) {
      const out = await post(initialize(version));
      expect(out.status).toBe(200);
      expect(out.era).toBe('legacy');
      expect(out.headers).toEqual({ 'content-type': 'application/json' });
      expect(text(out), version).toBe(initializeAnswer(version));
    }
  });

  it('initialize asking for 2026-07-28 (or any revision it does not know) is still answered with 2025-11-25', async () => {
    for (const version of ['2026-07-28', '2026-12-28', '2001-01-01']) {
      expect(text(await post(initialize(version))), version).toBe(initializeAnswer('2025-11-25'));
    }
  });

  it('the MCP-Protocol-Version header changes nothing, 2026-07-28 and newer dates included', async () => {
    const bare = text(await post(initialize('2025-11-25')));
    const list = text(await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
    for (const protocolVersion of ['2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28', '2026-12-28']) {
      const init = await post(initialize('2025-11-25'), { protocolVersion });
      expect(text(init), protocolVersion).toBe(bare);
      const listed = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { protocolVersion });
      expect(listed.era).toBe('legacy');
      expect(text(listed) === list, protocolVersion).toBe(true);
    }
  });

  it('tools/list: exactly the compact directory tools, in order, and no other key', async () => {
    const out = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = selectTools(null, 'directory').tools.map((t) => compactListedTool(listedTool(t)));
    expect(text(out) === JSON.stringify({ result: { tools }, jsonrpc: '2.0', id: 2 })).toBe(true);
    const core = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { toolsets: 'core' });
    const coreTools = selectTools('core', 'directory').tools.map(listedTool);
    expect(text(core) === JSON.stringify({ result: { tools: coreTools }, jsonrpc: '2.0', id: 2 })).toBe(true);
  });

  it('tools/call: one text block, and `isError` only on a failure', async () => {
    const out = await post({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'list_sales', arguments: { limit: 5 } },
    });
    expect(text(out)).toBe(
      JSON.stringify({
        result: { content: [{ type: 'text', text: JSON.stringify({ who: 'a', path: '/v1/sales' }, null, 2) }] },
        jsonrpc: '2.0',
        id: 3,
      }),
    );
    const unknown = await post({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'nope' } });
    expect(text(unknown)).toBe(
      JSON.stringify({
        // `content` before `isError`: the order the v1 SDK has always serialised a tool result in.
        result: {
          content: [
            { type: 'text', text: 'Unknown tool: nope. Use the tools/list method to discover available tools.' },
          ],
          isError: true,
        },
        jsonrpc: '2.0',
        id: 4,
      }),
    );
  });

  it('resources/list and resources/templates/list: the four views and no template', async () => {
    const out = await post({ jsonrpc: '2.0', id: 5, method: 'resources/list' });
    expect(text(out)).toBe(JSON.stringify({ result: { resources: listedViewResources() }, jsonrpc: '2.0', id: 5 }));
    expect(listedViewResources().map((r) => r.uri)).toEqual([
      'ui://crossly/orders.html',
      'ui://crossly/listings.html',
      'ui://crossly/sales.html',
      'ui://crossly/today.html',
    ]);
    const templates = await post({ jsonrpc: '2.0', id: 6, method: 'resources/templates/list' });
    expect(text(templates)).toBe(JSON.stringify({ result: { resourceTemplates: [] }, jsonrpc: '2.0', id: 6 }));
  });

  it('resources/read of an unknown URI keeps its code (-32002), and ping its empty result', async () => {
    const missing = await post({ jsonrpc: '2.0', id: 7, method: 'resources/read', params: { uri: 'ui://crossly/x' } });
    expect(text(missing)).toBe(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 7,
        error: { code: -32002, message: 'MCP error -32002: Resource not found', data: { uri: 'ui://crossly/x' } },
      }),
    );
    expect(text(await post({ jsonrpc: '2.0', id: 8, method: 'ping' }))).toBe(
      JSON.stringify({ result: {}, jsonrpc: '2.0', id: 8 }),
    );
  });

  it('carries no field of the newer revision in any answer', async () => {
    const bodies = [
      initialize('2025-11-25'),
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_sales', arguments: {} } },
      { jsonrpc: '2.0', id: 5, method: 'resources/list' },
      { jsonrpc: '2.0', id: 6, method: 'resources/templates/list' },
    ];
    for (const body of bodies) {
      const answer = text(await post(body));
      for (const marker of MODERN_ONLY) expect(answer.includes(marker), `${body.method}: ${marker}`).toBe(false);
    }
  });

  it('the methods of the newer revision do not exist without its envelope', async () => {
    for (const method of ['server/discover', 'skills/list', 'skills/get', 'tasks/get', 'events/list', 'events/poll']) {
      const out = await post({ jsonrpc: '2.0', id: 9, method });
      expect(out.status, method).toBe(200);
      expect(out.era, method).toBe('legacy');
      expect((out.body as { error: { code: number } }).error.code, method).toBe(-32601);
    }
  });

  it('a batch, a notification and a client that declares extensions in initialize are answered as before', async () => {
    const batch = await post([initialize('2025-06-18'), { jsonrpc: '2.0', id: 2, method: 'resources/list' }]);
    expect((batch.body as { id: number }[]).map((r) => r.id)).toEqual([1, 2]);
    expect(JSON.stringify((batch.body as unknown[])[0])).toBe(initializeAnswer('2025-06-18'));
    const note = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(note.status).toBe(202);
    // Extensions are declared per request in 2026-07-28; an initialize that names some is still a plain initialize.
    const withExtensions = await post({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: { extensions: { 'io.modelcontextprotocol/tasks': {}, 'io.modelcontextprotocol/ui': {} } },
        clientInfo: { name: 'claude-ai', version: '1.0.0' },
      },
    });
    expect(text(withExtensions)).toBe(initializeAnswer('2025-11-25'));
  });

  it('only the envelope selects the newer revision: `_meta` without it is an older-revision request', async () => {
    const out = await post({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'list_sales', arguments: {}, _meta: { progressToken: 'p1' } },
    });
    expect(out.era).toBe('legacy');
    expect(text(out).includes('"resultType"')).toBe(false);
    const modernOne = await handleHostedMcpPost({
      client,
      body: { jsonrpc: '2.0', id: 3, method: 'tools/list', params: { _meta: envelope() } },
      mcpHeaders: { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'tools/list' },
    });
    expect(modernOne.era).toBe('modern');
  });
});
