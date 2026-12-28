/**
 * The hosted endpoint's protocol half (hosted.ts): one stateless Streamable HTTP POST per call, the same server
 * factory as stdio, tools run against the caller's client only.
 */
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';

import type { ToolClient, ToolRequest } from '../api.js';
import { handleHostedMcpPost } from '../hosted.js';

function recordingClient(label: string, delayMs = 0) {
  const calls: ToolRequest[] = [];
  const client: ToolClient = {
    raw: {
      request: async <T>(opts: ToolRequest): Promise<T> => {
        calls.push(opts);
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        return { who: label, path: opts.path } as T;
      },
    },
  };
  return { client, calls };
}

const rpc = (id: number, method: string, params?: unknown) => ({
  jsonrpc: '2.0',
  id,
  method,
  ...(params ? { params } : {}),
});

describe('handleHostedMcpPost', () => {
  it('answers initialize with the negotiated version and the toolsets it serves', async () => {
    const { client } = recordingClient('a');
    const out = await handleHostedMcpPost({
      client,
      body: rpc(1, 'initialize', {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      }),
    });
    expect(out.status).toBe(200);
    expect(out.headers['content-type']).toBe('application/json');
    const body = out.body as {
      id: number;
      result: { protocolVersion: string; serverInfo: { name: string }; instructions: string };
    };
    expect(body.id).toBe(1);
    expect(body.result.protocolVersion).toBe(LATEST_PROTOCOL_VERSION);
    expect(body.result.serverInfo.name).toBe('@crossly/mcp');
    expect(body.result.instructions).toMatch(/Toolsets served: directory\./);
    expect(body.result.instructions).toMatch(/reconnecting with \?toolsets=<names>.*: listings, inventory, orders/);
    expect(out.toolsets).toEqual(['directory']);
  });

  it('serves the directory toolset by default and core or all only when asked', async () => {
    const { client } = recordingClient('a');
    const names = (o: Awaited<ReturnType<typeof handleHostedMcpPost>>) =>
      (o.body as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
    const bare = names(await handleHostedMcpPost({ client, body: rpc(2, 'tools/list') }));
    const core = names(await handleHostedMcpPost({ client, toolsets: 'core', body: rpc(3, 'tools/list') }));
    expect(bare).toContain('list_listings');
    expect(bare).toContain('list_sales');
    expect(bare).not.toContain('refund_order');
    expect(core).toContain('refund_order');
    expect(core.length).toBeGreaterThan(bare.length);
  });

  it('lists only the requested toolsets', async () => {
    const { client } = recordingClient('a');
    const orders = await handleHostedMcpPost({ client, toolsets: 'orders', body: rpc(2, 'tools/list') });
    const all = await handleHostedMcpPost({ client, toolsets: 'all', body: rpc(3, 'tools/list') });
    const names = (o: typeof orders) =>
      (o.body as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
    expect(names(orders)).toContain('list_sales');
    expect(names(orders)).not.toContain('list_listings');
    expect(names(all).length).toBeGreaterThan(2000);
    expect(names(all)).toEqual(expect.arrayContaining(names(orders)));
  });

  it('runs a tool against the caller client, and concurrent callers never cross', async () => {
    const a = recordingClient('alice', 20);
    const b = recordingClient('bob', 0);
    const call = (id: number) => rpc(id, 'tools/call', { name: 'list_sales', arguments: { limit: 5 } });
    const [ra, rb] = await Promise.all([
      handleHostedMcpPost({ client: a.client, body: call(10) }),
      handleHostedMcpPost({ client: b.client, body: call(11) }),
    ]);
    const text = (r: typeof ra) => (r.body as { result: { content: { text: string }[] } }).result.content[0]!.text;
    expect(JSON.parse(text(ra)).who).toBe('alice');
    expect(JSON.parse(text(rb)).who).toBe('bob');
    expect(a.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(1);
    expect(a.calls[0]!.method).toBe('GET');
    expect(a.calls[0]!.path).toBe('/v1/sales');
    expect(ra.tools).toEqual(['list_sales']);
  });

  it('turns a failing API call into a tool error, not a protocol error', async () => {
    const client: ToolClient = {
      raw: {
        request: async () => {
          throw new Error('missing scope sales:read');
        },
      },
    };
    const out = await handleHostedMcpPost({
      client,
      body: rpc(4, 'tools/call', { name: 'list_sales', arguments: {} }),
    });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({
      id: 4,
      result: { isError: true, content: [{ type: 'text', text: 'missing scope sales:read' }] },
    });
  });

  it('does not serve a tool outside the chosen toolsets', async () => {
    const { client, calls } = recordingClient('a');
    const out = await handleHostedMcpPost({
      client,
      toolsets: 'listings',
      body: rpc(5, 'tools/call', { name: 'list_sales', arguments: {} }),
    });
    expect(out.body).toMatchObject({ result: { isError: true } });
    expect(calls).toEqual([]);
  });

  it('answers a batch in order, and a notification with 202 and no body', async () => {
    const { client } = recordingClient('a');
    const batch = await handleHostedMcpPost({ client, body: [rpc(6, 'ping'), rpc(7, 'tools/list')] });
    expect((batch.body as { id: number }[]).map((r) => r.id)).toEqual([6, 7]);
    const note = await handleHostedMcpPost({ client, body: { jsonrpc: '2.0', method: 'notifications/initialized' } });
    expect(note.status).toBe(202);
    expect(note.body).toBeUndefined();
  });

  it('refuses an unknown toolset, an unsupported protocol version and a non-JSON-RPC body with 400', async () => {
    const { client } = recordingClient('a');
    const unknown = await handleHostedMcpPost({ client, toolsets: 'lisstings', body: rpc(8, 'tools/list') });
    expect(unknown.status).toBe(400);
    expect(unknown.body).toMatchObject({ error: { code: -32602, message: expect.stringMatching(/lisstings/) } });
    const version = await handleHostedMcpPost({ client, protocolVersion: '1999-01-01', body: rpc(9, 'ping') });
    expect(version.status).toBe(400);
    // A revision newer than any this server knows is a newer client, not a mistake.
    const newer = await handleHostedMcpPost({ client, protocolVersion: '2999-01-01', body: rpc(10, 'ping') });
    expect(newer.status).toBe(200);
    const junk = await handleHostedMcpPost({ client, body: { hello: 'world' } });
    expect(junk.status).toBe(400);
    expect(junk.body).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32600 } });
  });
});
