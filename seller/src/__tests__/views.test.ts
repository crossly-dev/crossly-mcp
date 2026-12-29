/**
 * MCP Apps (view-meta.ts, views.ts, server.ts): tools that have a view name a `ui://` resource, the server lists and
 * serves those resources, and adding them changed nothing else about the tools.
 *
 * The default (directory) tool list is under review at two directories: a tool's name, title, description, input
 * schema and annotations there must not move without a re-review. `fixtures/directory-tools.fingerprints.json` is that
 * list as it was last sent for review, one hash per tool (regenerated 2026-12-28 for the Connectors Directory's 120 KB
 * limit and its AI disclosure rule: 93 tools, shorter texts, the AI sentences of ai-disclosure.ts). When you change
 * a default tool ON PURPOSE, regenerate the file with the `fingerprint` function below and say so in the PR.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { listedTool } from '../annotations.js';
import {
  VIEW_DOCUMENTS,
  VIEW_MAX_BYTES,
  VIEW_RESOURCE_MIME_TYPE,
  VIEW_RESOURCE_URI_META_KEY,
  VIEW_SDK_VERSION,
  VIEW_SOURCE_HASH,
  VIEW_SPEC_VERSION,
} from '../generated/view-bundle.js';
import { handleHostedMcpPost } from '../hosted.js';
import { ALL_TOOLS } from '../registry.js';
import { selectTools } from '../toolsets.js';
import { LEGACY_RESOURCE_URI_META_KEY, toolViewMeta, VIEW_NAMES, viewUri } from '../view-meta.js';
import { listedViewResources, readViewResource, VIEW_IMAGE_ORIGINS, viewHtml } from '../views.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = join(HERE, '..', '..');

type Listed = {
  name: string;
  title?: string;
  description: string;
  inputSchema: unknown;
  annotations: unknown;
  _meta?: { ui?: { resourceUri?: string }; [key: string]: unknown };
};

async function rpc(method: string, params?: unknown, toolsets?: string) {
  const res = await handleHostedMcpPost({
    body: { jsonrpc: '2.0', id: 1, method, ...(params ? { params } : {}) },
    toolsets,
    // No tool is called here: a client that would fail loudly if one were.
    client: {
      raw: {
        request: async () => {
          throw new Error('views.test.ts must not reach the api');
        },
      },
    },
  });
  return res.body as { result?: Record<string, unknown>; error?: { code: number; message: string; data?: unknown } };
}

const hostedTools = async (toolsets?: string) =>
  (await rpc('tools/list', undefined, toolsets)).result!.tools as Listed[];

/** What the directories reviewed of a tool: everything `tools/list` serves for it except `_meta`. */
function fingerprint(tool: Listed): string {
  const { name, title, description, inputSchema, annotations } = tool;
  return createHash('sha256')
    .update(JSON.stringify({ name, title, description, inputSchema, annotations }))
    .digest('hex')
    .slice(0, 16);
}

/** The tools that carry a view, and the view each one names. */
const EXPECTED_VIEWS: Record<string, (typeof VIEW_NAMES)[number]> = {
  list_orders: 'orders',
  list_listings: 'listings',
  get_listing: 'listings',
  get_analytics_summary: 'sales',
  get_analytics_timeseries: 'sales',
  get_analytics_today: 'today',
};

describe('tools/list carries the view metadata and nothing else moved', () => {
  it('the default list is byte-identical to the reviewed one for all 93 tools, apart from _meta', async () => {
    const reviewed = JSON.parse(
      readFileSync(join(HERE, 'fixtures', 'directory-tools.fingerprints.json'), 'utf8'),
    ) as Record<string, string>;
    const tools = await hostedTools();
    expect(Object.keys(reviewed)).toHaveLength(93);
    expect(tools.map((t) => t.name)).toEqual(Object.keys(reviewed));
    const moved = tools.filter((t) => fingerprint(t) !== reviewed[t.name]).map((t) => t.name);
    expect(moved, 'name / title / description / inputSchema / annotations changed for these default tools').toEqual([]);
    // No key the reviewed list did not have, except _meta.
    const keys = new Set(tools.flatMap((t) => Object.keys(t)));
    expect([...keys].sort()).toEqual(['_meta', 'annotations', 'description', 'inputSchema', 'name', 'title']);
  });

  it('exactly the six read tools carry a view, in the default list and in every toolset', async () => {
    const withView = (tools: Listed[]) =>
      Object.fromEntries(tools.filter((t) => t._meta).map((t) => [t.name, t._meta!.ui?.resourceUri]));
    const expected = Object.fromEntries(Object.entries(EXPECTED_VIEWS).map(([name, view]) => [name, viewUri(view)]));
    expect(withView(await hostedTools())).toEqual(expected);
    expect(withView(await hostedTools('all'))).toEqual(expected);
    // The stdio server lists through the same function.
    expect(withView(ALL_TOOLS.map((t) => listedTool(t) as Listed))).toEqual(expected);
  });

  it('writes the standard key and the legacy flat key, and only those', () => {
    expect(LEGACY_RESOURCE_URI_META_KEY).toBe(VIEW_RESOURCE_URI_META_KEY);
    expect(toolViewMeta('orders')).toEqual({
      ui: { resourceUri: 'ui://crossly/orders.html' },
      'ui/resourceUri': 'ui://crossly/orders.html',
    });
  });

  it('only read-only tools have a view (a view opens beside a read; its writes are confirmed in the view)', () => {
    for (const tool of ALL_TOOLS.filter((t) => t.view)) {
      expect(listedTool(tool).annotations.readOnlyHint, tool.name).toBe(true);
    }
  });

  it('every tool with a view points at a resource the server lists and can read', async () => {
    const listedUris = new Set(listedViewResources().map((r) => r.uri));
    const tools = ALL_TOOLS.filter((t) => t.view);
    expect(tools.length).toBe(Object.keys(EXPECTED_VIEWS).length);
    for (const tool of tools) {
      const uri = (listedTool(tool) as Listed)._meta!.ui!.resourceUri!;
      expect(listedUris.has(uri), `${tool.name} → ${uri}`).toBe(true);
      const read = await rpc('resources/read', { uri });
      expect((read.result!.contents as { uri: string }[])[0]!.uri, tool.name).toBe(uri);
    }
  });

  it('keeps the default list inside the directory limit: the metadata costs well under 1 KB', async () => {
    const tools = await hostedTools();
    const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
    expect(bytes({ tools })).toBeLessThan(120_000); // the directory's limit for the whole list
    expect(bytes({ tools })).toBeLessThan(118_000); // what directory-size.test.ts holds, for headroom
    const metaBytes = tools.reduce((sum, t) => sum + (t._meta ? bytes(t._meta) + '"_meta":,'.length : 0), 0);
    expect(metaBytes).toBeLessThan(1_000);
    expect(Math.max(...tools.map((t) => bytes(t)))).toBeLessThan(100_000);
  });
});

describe('the hosted endpoint serves the views as resources', () => {
  it('declares the resources capability beside tools', async () => {
    const init = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(init.result!.capabilities).toEqual({ tools: {}, resources: {} });
  });

  it('resources/list returns the four views with the MCP Apps MIME type and their metadata', async () => {
    const resources = (await rpc('resources/list')).result!.resources as {
      uri: string;
      name: string;
      title: string;
      description: string;
      mimeType: string;
      _meta: { ui: { csp: { connectDomains: string[]; resourceDomains: string[] }; prefersBorder: boolean } };
    }[];
    expect(resources.map((r) => r.uri)).toEqual(VIEW_NAMES.map(viewUri));
    expect(resources.map((r) => r.uri)).toEqual([
      'ui://crossly/orders.html',
      'ui://crossly/listings.html',
      'ui://crossly/sales.html',
      'ui://crossly/today.html',
    ]);
    for (const r of resources) {
      expect(r.mimeType, r.uri).toBe('text/html;profile=mcp-app');
      expect(r.name && r.title && r.description, r.uri).toBeTruthy();
      // Strict by declaration: no connect origin at all, images from Crossly's own origins only.
      expect(r._meta.ui.csp.connectDomains, r.uri).toEqual([]);
      expect(r._meta.ui.csp.resourceDomains, r.uri).toEqual([...VIEW_IMAGE_ORIGINS]);
      expect(r._meta.ui.prefersBorder, r.uri).toBe(true);
      // Host-specific: Claude validates ui.domain against a hash of the connector URL, so it is not set.
      expect(r._meta.ui, r.uri).not.toHaveProperty('domain');
    }
    expect(VIEW_IMAGE_ORIGINS.every((o) => /^https:\/\/([a-z0-9-]+\.)?crossly\.net$/.test(o))).toBe(true);
  });

  it('resources/read returns each view as one self-contained HTML document', async () => {
    for (const view of VIEW_NAMES) {
      const uri = viewUri(view);
      const contents = (await rpc('resources/read', { uri })).result!.contents as {
        uri: string;
        mimeType: string;
        text: string;
        _meta: { ui: { csp: unknown } };
      }[];
      expect(contents).toHaveLength(1);
      const [item] = contents;
      expect(item!.uri).toBe(uri);
      expect(item!.mimeType).toBe(VIEW_RESOURCE_MIME_TYPE);
      expect(item!._meta.ui.csp).toEqual({ connectDomains: [], resourceDomains: [...VIEW_IMAGE_ORIGINS] });
      const html = item!.text;
      expect(html.startsWith('<!doctype html>')).toBe(true);
      expect(html).toContain(`<body data-view="${view}">`);
      expect(html).toBe(viewHtml(view));
      // Self-contained: nothing is loaded by URL, and the script never opens a connection of its own.
      expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=|@import\s/i);
      expect(html).not.toMatch(/\bfetch\(|XMLHttpRequest|new WebSocket|EventSource\(/);
      expect(html.match(/<script>/g)).toHaveLength(1);
    }
  });

  it('answers a URI that is not a view with "Resource not found", and lists no templates', async () => {
    for (const uri of ['ui://crossly/nope.html', 'ui://other/orders.html', 'file:///etc/passwd', '']) {
      const read = await rpc('resources/read', { uri });
      expect(read.result, uri).toBeUndefined();
      expect(read.error!.code, uri).toBe(-32002);
      expect(readViewResource(uri), uri).toBeNull();
    }
    expect((await rpc('resources/templates/list')).result).toEqual({ resourceTemplates: [] });
  });

  it('serves the same views whatever toolsets the URL names', async () => {
    const uris = async (toolsets?: string) =>
      ((await rpc('resources/list', undefined, toolsets)).result!.resources as { uri: string }[]).map((r) => r.uri);
    expect(await uris('inventory')).toEqual(await uris());
    expect(await uris('all')).toEqual(await uris());
  });
});

describe('the built view documents', () => {
  it('there is one small document per view: each under 24 KB (they were one 255 KB document with the SDK inside)', () => {
    expect(Object.keys(VIEW_DOCUMENTS)).toEqual([...VIEW_NAMES]);
    // Built sizes with the actions: orders 22.5 KB, listings 22.3 KB, sales 20.3 KB, today 16.7 KB (they were 14.8 to
    // 18.4 KB read-only). The build (scripts/build-views.mjs MAX_VIEW_BYTES) refuses to write a larger one, and the
    // cap itself may never pass 30,720 bytes. A directory reads every resource.
    expect(VIEW_MAX_BYTES).toBeLessThanOrEqual(30_720);
    for (const view of VIEW_NAMES) {
      expect(Buffer.byteLength(viewHtml(view)), view).toBeLessThan(VIEW_MAX_BYTES);
      expect(viewHtml(view), view).toBe(VIEW_DOCUMENTS[view]);
    }
  });

  it('bundles nothing of the MCP Apps SDK: the views speak its protocol through their own client', () => {
    for (const view of VIEW_NAMES) {
      const html = viewHtml(view);
      // Marks of the SDK's `App` and of the schema validator it brings.
      expect(html, view).not.toMatch(/\[ext-apps\]|\[MCP Apps\]|safeParse|ZodError|sandbox-proxy-ready/);
      // What the client sends, as the SDK does (views-conformance.test.ts drives it with the SDK's host side).
      expect(html, view).toContain('"ui/initialize"');
      expect(html, view).toContain(`protocolVersion:"${VIEW_SPEC_VERSION}"`);
    }
  });

  it('was built with the SDK version the package pins, for the spec revision this code was written against', () => {
    const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')) as {
      devDependencies?: Record<string, string>;
    };
    const pinned = manifest.devDependencies?.['@modelcontextprotocol/ext-apps'];
    // The public mirror drops nothing here, but be exact only where the pin exists.
    if (pinned) expect(VIEW_SDK_VERSION).toBe(pinned.replace(/^[\^~]/, ''));
    expect(VIEW_SPEC_VERSION).toBe('2026-01-26');
    expect(VIEW_RESOURCE_MIME_TYPE).toBe('text/html;profile=mcp-app');
  });

  it('says nothing about how a marketplace is connected, in any text a person can read', () => {
    // The words the views themselves write (their sources), not the bundled SDK's protocol identifiers.
    const viewsDir = join(PACKAGE_DIR, 'views', 'src');
    if (!existsSync(viewsDir)) return; // a checkout without the view sources (the bundle is what ships)
    const banned = /cookie|extension|session|sign[ -]?in|log[ -]?in|password|credential|token|oauth/i;
    const sources = ['main.ts', 'client.ts', 'shared.ts', 'actions.ts', 'orders.ts', 'listings.ts', 'sales.ts', 'today.ts'];
    for (const file of sources) {
      const source = readFileSync(join(viewsDir, file), 'utf8');
      // String literals only: comments and identifiers (e.g. the SDK's import path) are not shown to anyone.
      const strings = source.match(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g) ?? [];
      const hits = strings.filter((s) => banned.test(s) && !s.includes('@modelcontextprotocol/ext-apps'));
      expect(hits, file).toEqual([]);
    }
    for (const r of listedViewResources()) expect(`${r.title} ${r.description}`).not.toMatch(banned);
  });

  it('is not older than its sources (run `pnpm --filter @crossly/mcp build:views` and commit)', async () => {
    const hasher = join(PACKAGE_DIR, 'scripts', 'view-source-hash.mjs');
    if (!existsSync(hasher) || !existsSync(join(PACKAGE_DIR, 'views', 'src'))) return; // sources not in this checkout
    const { viewSourceHash } = (await import(pathToFileURL(hasher).href)) as {
      viewSourceHash: (packageDir: string) => string;
    };
    expect(viewSourceHash(PACKAGE_DIR)).toBe(VIEW_SOURCE_HASH);
  });
});

describe('selecting tools does not lose the view', () => {
  it('the directory toolset and the named toolsets serve the same ToolDef, view included', () => {
    const directory = new Map(selectTools(undefined, 'directory').tools.map((t) => [t.name, t]));
    for (const [name, view] of Object.entries(EXPECTED_VIEWS)) {
      expect(directory.get(name)?.view, name).toBe(view);
    }
  });
});
