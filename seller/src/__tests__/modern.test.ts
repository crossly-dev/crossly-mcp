/**
 * Revision 2026-07-28 on the hosted endpoint (modern.ts): no `initialize`, `server/discover`, the per-request
 * envelope, and the same tools and views as the older revisions.
 */
import { describe, expect, it } from 'vitest';

import { handleHostedMcpPost, HOSTED_PROTOCOL_VERSIONS } from '../hosted.js';
import { envelopeVersion, MODERN_PROTOCOL_VERSIONS } from '../modern.js';
import { SERVER_NAME, SERVER_VERSION } from '../server.js';
import { envelope, errorOf, MODERN, modern, recordingClient, resultOf } from './_modern.js';

const SERVER_INFO = { 'io.modelcontextprotocol/serverInfo': { name: SERVER_NAME, version: SERVER_VERSION } };
const legacy = (method: string, params?: unknown) => ({ jsonrpc: '2.0', id: 1, method, ...(params ? { params } : {}) });

describe('revision 2026-07-28: server/discover', () => {
  it('answers with the revision, the capabilities and the instructions, with no initialize before it', async () => {
    const out = await modern('server/discover');
    expect(out.status).toBe(200);
    expect(out.era).toBe('modern');
    expect(out.methods).toEqual(['server/discover']);
    const result = resultOf<Record<string, unknown>>(out);
    expect(result.supportedVersions).toEqual([...MODERN_PROTOCOL_VERSIONS]);
    expect(result.supportedVersions).toEqual([MODERN]);
    expect(result.resultType).toBe('complete');
    expect(result.instructions).toMatch(/Toolsets served: directory\./);
    expect(result._meta).toEqual(SERVER_INFO);
    expect(typeof result.ttlMs).toBe('number');
    expect(result.cacheScope).toBe('public');
  });

  it('advertises tools and resources and nothing it cannot keep: no listChanged, no subscribe', async () => {
    const { capabilities } = resultOf<{ capabilities: Record<string, Record<string, unknown>> }>(
      await modern('server/discover'),
    );
    expect(capabilities.tools).toEqual({ listChanged: false });
    expect(capabilities.resources).toEqual({ listChanged: false });
    expect(capabilities).not.toHaveProperty('prompts');
    expect(capabilities).not.toHaveProperty('logging');
  });

  it('names the toolsets of the URL in its instructions', async () => {
    const core = resultOf<{ instructions: string }>(await modern('server/discover', {}, { toolsets: 'core' }));
    expect(core.instructions).toMatch(/Toolsets served: listings, inventory, orders/);
  });

  it('lists the revision first among the ones the endpoint serves', () => {
    expect(HOSTED_PROTOCOL_VERSIONS[0]).toBe(MODERN);
    for (const v of ['2025-11-25', '2025-06-18', '2025-03-26']) expect(HOSTED_PROTOCOL_VERSIONS).toContain(v);
  });
});

describe('revision 2026-07-28: tools', () => {
  it('lists exactly the tools the older revisions list: same definitions, same order', async () => {
    const { client } = recordingClient('a');
    for (const toolsets of [undefined, 'orders']) {
      const old = await handleHostedMcpPost({ client, toolsets, body: legacy('tools/list') });
      const now = await modern('tools/list', {}, { toolsets });
      const oldTools = resultOf<{ tools: unknown[] }>(old).tools;
      const result = resultOf<{ tools: unknown[] } & Record<string, unknown>>(now);
      expect(JSON.stringify(result.tools)).toBe(JSON.stringify(oldTools));
      expect(result.resultType).toBe('complete');
      expect(result._meta).toEqual(SERVER_INFO);
    }
  });

  it('keeps the default list under the directory size limit', async () => {
    const out = await modern('tools/list');
    expect(Buffer.byteLength(JSON.stringify(out.body))).toBeLessThan(118_000);
  });

  it('runs a tool as the caller and answers with the same content as the older revisions', async () => {
    const a = recordingClient('alice');
    const args = { name: 'list_sales', arguments: { limit: 5 } };
    const now = await modern('tools/call', args, { name: 'list_sales', client: a.client });
    const old = await handleHostedMcpPost({ client: a.client, body: legacy('tools/call', args) });
    expect(now.status).toBe(200);
    expect(now.tools).toEqual(['list_sales']);
    const result = resultOf<{ content: unknown; resultType: string; isError?: boolean }>(now);
    expect(result.content).toEqual(resultOf<{ content: unknown }>(old).content);
    expect(result.resultType).toBe('complete');
    expect(result.isError).toBeUndefined();
    expect(a.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /v1/sales', 'GET /v1/sales']);
    expect(a.calls[0]!.query).toEqual({ limit: 5 });
  });

  it('never crosses concurrent callers', async () => {
    const a = recordingClient('alice', undefined, 20);
    const b = recordingClient('bob');
    const call = (client: typeof a.client) =>
      modern('tools/call', { name: 'list_sales', arguments: {} }, { name: 'list_sales', client });
    const [ra, rb] = await Promise.all([call(a.client), call(b.client)]);
    const who = (o: typeof ra) => JSON.parse(resultOf<{ content: { text: string }[] }>(o).content[0]!.text).who;
    expect(who(ra)).toBe('alice');
    expect(who(rb)).toBe('bob');
  });

  it('answers an unknown tool, and a failing API call, as a tool error', async () => {
    const unknown = await modern('tools/call', { name: 'nope', arguments: {} }, { name: 'nope' });
    expect(resultOf<{ isError: boolean }>(unknown).isError).toBe(true);
    const failing = recordingClient('x', () => {
      throw new Error('missing scope sales:read');
    });
    const failed = await modern(
      'tools/call',
      { name: 'list_sales', arguments: {} },
      { name: 'list_sales', client: failing.client },
    );
    expect(resultOf(failed)).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: 'missing scope sales:read' }],
    });
  });

  it('does not serve a tool outside the chosen toolsets', async () => {
    const { client, calls } = recordingClient('a');
    const out = await modern(
      'tools/call',
      { name: 'list_sales', arguments: {} },
      { name: 'list_sales', toolsets: 'listings', client },
    );
    expect(resultOf<{ isError: boolean }>(out).isError).toBe(true);
    expect(calls).toEqual([]);
  });
});

describe('revision 2026-07-28: resources', () => {
  it('lists the MCP Apps views with the fields the older revisions serve', async () => {
    const { client } = recordingClient('a');
    const old = resultOf<{ resources: unknown[] }>(
      await handleHostedMcpPost({ client, body: legacy('resources/list') }),
    );
    const now = resultOf<{ resources: Record<string, unknown>[] }>(await modern('resources/list'));
    expect(now.resources.filter((r) => String(r.uri).startsWith('ui://'))).toEqual(old.resources);
  });

  it('reads a view, and answers an unknown URI with invalid params (-32602, the code of this revision)', async () => {
    const uri = 'ui://crossly/orders.html';
    const read = resultOf<{ contents: { uri: string; mimeType: string; text: string; _meta: unknown }[] }>(
      await modern('resources/read', { uri }, { name: uri }),
    );
    expect(read.contents).toHaveLength(1);
    expect(read.contents[0]!.mimeType).toBe('text/html;profile=mcp-app');
    expect(read.contents[0]!.text).toContain('<body data-view="orders">');
    expect(read.contents[0]!._meta).toBeTruthy();
    const missing = 'ui://crossly/nope.html';
    const out = await modern('resources/read', { uri: missing }, { name: missing });
    expect(errorOf(out).code).toBe(-32602);
  });
});

describe('revision 2026-07-28: what the revision refuses', () => {
  it('has no initialize, no ping and no long-lived stream: method not found, HTTP 404', async () => {
    for (const method of ['initialize', 'ping', 'subscriptions/listen', 'events/stream', 'does/not-exist']) {
      const out = await modern(method);
      expect(out.status, method).toBe(404);
      expect(errorOf(out).code, method).toBe(-32601);
      expect((out.body as { id: unknown }).id, method).toBe(1);
    }
  });

  it('refuses a revision it does not serve with the list of the ones it does (-32022)', async () => {
    const out = await modern('tools/list', {}, { version: '2027-01-01' });
    expect(out.status).toBe(400);
    expect(errorOf(out)).toMatchObject({ code: -32022, data: { supported: [MODERN], requested: '2027-01-01' } });
  });

  it('refuses headers that are missing or disagree with the body (-32020)', async () => {
    const noHeaders = await modern('tools/list', {}, { headers: {} });
    expect(noHeaders.status).toBe(400);
    expect(errorOf(noHeaders).code).toBe(-32020);
    const wrongName = await modern('tools/call', { name: 'list_sales', arguments: {} }, { name: 'list_orders' });
    expect(wrongName.status).toBe(400);
    expect(errorOf(wrongName).code).toBe(-32020);
  });

  it('takes the protocol version header from `protocolVersion` when no header map is given', async () => {
    const { client } = recordingClient('a');
    const out = await handleHostedMcpPost({
      client,
      protocolVersion: MODERN,
      body: { jsonrpc: '2.0', id: 1, method: 'ping', params: { _meta: envelope() } },
    });
    // Past the version check (the Mcp-Method header is what it misses now).
    expect(errorOf(out).message).toMatch(/Mcp-Method/i);
  });

  it('refuses a batch that carries the envelope, and accepts a notification with 202 and no body', async () => {
    const { client } = recordingClient('a');
    const batch = await handleHostedMcpPost({
      client,
      body: [{ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: envelope() } }],
    });
    expect(batch.status).toBe(400);
    expect(errorOf(batch).code).toBe(-32600);
    const note = await handleHostedMcpPost({
      client,
      body: { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1, _meta: envelope() } },
      mcpHeaders: { 'mcp-protocol-version': MODERN, 'mcp-method': 'notifications/cancelled' },
    });
    expect(note.status).toBe(202);
    expect(note.body).toBeUndefined();
    expect(note.era).toBe('modern');
  });
});

describe('envelopeVersion', () => {
  it('reads the revision out of params._meta and nothing else', () => {
    expect(envelopeVersion({ jsonrpc: '2.0', id: 1, method: 'x', params: { _meta: envelope() } })).toBe(MODERN);
    expect(envelopeVersion({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).toBeNull();
    expect(envelopeVersion({ method: 'tools/call', params: { name: 'a', _meta: { progressToken: 1 } } })).toBeNull();
    expect(envelopeVersion({ method: 'initialize', params: { protocolVersion: MODERN } })).toBeNull();
    expect(envelopeVersion([{ params: { _meta: envelope() } }])).toBeNull();
    expect(envelopeVersion(null)).toBeNull();
    expect(envelopeVersion('x')).toBeNull();
  });
});
