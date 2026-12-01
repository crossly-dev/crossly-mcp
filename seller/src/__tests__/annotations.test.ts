/**
 * Tool annotations (src/annotations.ts): every tool carries a title and a read-only or destructive hint (Anthropic's
 * Connectors Directory requirement), reads are marked read-only so MCP clients run them without a prompt, deletes and
 * money-moving writes destructive, and nothing that writes is ever called read-only. Every tool also carries
 * readOnlyHint, destructiveHint and openWorldHint as explicit booleans (OpenAI's ChatGPT app directory requirement).
 */
import { describe, expect, it } from 'vitest';

import {
  annotationsForMethod,
  listedTool,
  MANUAL_ANNOTATIONS,
  methodFromSource,
  OPEN_WORLD_READ_ROUTES,
  OPEN_WORLD_TOOLS,
  titleFromName,
  toolAnnotations,
  toolMethod,
  toolRoutes,
} from '../annotations.js';
import { OPERATIONS } from '../generated/operations.js';
import { ALL_TOOLS } from '../registry.js';
import { toolErrorText } from '../server.js';
import { selectTools } from '../toolsets.js';

describe('methodFromSource', () => {
  it('reads the one kind of call a handler makes', () => {
    expect(methodFromSource('(args) => apiGet(`/v1/orders`, args)')).toBe('GET');
    expect(methodFromSource('(args) => storeGet("/v1/webhooks", args)')).toBe('GET');
    expect(methodFromSource("(args) => storeSend('DELETE', `/v1/webhooks/${args.id}`, args)")).toBe('DELETE');
    expect(methodFromSource('(args) => apiPut(`/v1/x`, args)')).toBe('PUT');
    expect(methodFromSource("(a) => storeSend('POST', '/v1/x', a)")).toBe('POST');
  });

  it('gives up on a handler that reads and writes, or calls nothing it can see', () => {
    expect(methodFromSource('async (a) => { await apiGet("/v1/a"); return apiPost("/v1/b", a); }')).toBeNull();
    expect(methodFromSource('(a) => helper(a)')).toBeNull();
  });
});

describe('annotationsForMethod', () => {
  it('maps methods to hints, with an explicit destructiveHint on every write', () => {
    expect(annotationsForMethod('GET')).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true });
    expect(annotationsForMethod('DELETE')).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
    });
    expect(annotationsForMethod('PUT')).toEqual({ readOnlyHint: false, destructiveHint: false, idempotentHint: true });
    expect(annotationsForMethod('POST')).toEqual({ readOnlyHint: false, destructiveHint: false });
    expect(annotationsForMethod(null)).toBeUndefined();
  });
});

describe('titleFromName', () => {
  it('sentence-cases the name and keeps acronyms', () => {
    expect(titleFromName('list_bulk_delist')).toBe('List bulk delist');
    expect(titleFromName('export_listings_csv')).toBe('Export listings CSV');
    expect(titleFromName('create_sku_preset')).toBe('Create SKU preset');
    expect(titleFromName('add_ai_key')).toBe('Add AI key');
  });
});

describe('the registry', () => {
  const opMethod = (op: string) => (OPERATIONS as Record<string, { method: string }>)[op]?.method.toUpperCase();
  const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));

  it('a tool that names its operation takes that route method', () => {
    const named = ALL_TOOLS.filter((t) => t.operation && opMethod(t.operation));
    expect(named.length).toBeGreaterThan(100);
    for (const t of named) expect(toolMethod(t), t.name).toBe(opMethod(t.operation!));
  });

  it('marks read tools read-only and never a write tool', () => {
    const readOnly = ALL_TOOLS.filter((t) => toolAnnotations(t).readOnlyHint === true);
    // Most of the registry is reads; the derivation must find the bulk of them.
    expect(readOnly.length).toBeGreaterThan(ALL_TOOLS.length / 4);
    for (const t of readOnly) {
      if (t.operation && opMethod(t.operation)) expect(opMethod(t.operation), t.name).toBe('GET');
      if (!MANUAL_ANNOTATIONS[t.name]) expect(toolMethod(t), t.name).toBe('GET');
      expect(t.name, 'a read-only tool named like a write').not.toMatch(/^(delete|remove|create|cancel)_/);
    }
  });

  it('the hints Hermes asked about: list tools read-only, deletes destructive', () => {
    expect(toolAnnotations(byName.get('list_webhooks')!).readOnlyHint).toBe(true);
    expect(toolAnnotations(byName.get('delete_webhook')!)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(toolAnnotations(byName.get('test_webhook')!).readOnlyHint).toBe(false);
  });

  it('irreversible and money-moving writes are destructive, additive writes are not', () => {
    for (const name of [
      'delist',
      'refund_order',
      'respond_to_offer',
      'order_label',
      'cancel_order',
      'list_bulk_delist',
    ]) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    }
    for (const name of ['create_inventory_item', 'update_listing', 'create_saved_view']) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    }
  });

  it('every tool the derivation cannot classify is decided by hand, and every manual entry is a real tool', () => {
    const undecided = ALL_TOOLS.filter((t) => annotationsForMethod(toolMethod(t)) === undefined)
      .map((t) => t.name)
      .filter((name) => !MANUAL_ANNOTATIONS[name]);
    expect(undecided, 'classify these in MANUAL_ANNOTATIONS (src/annotations.ts)').toEqual([]);
    for (const name of Object.keys(MANUAL_ANNOTATIONS)) expect(byName.has(name), name).toBe(true);
  });

  it('tools/list carries the title and the annotations', () => {
    const t = byName.get('list_webhooks')!;
    expect(listedTool(t)).toMatchObject({
      name: 'list_webhooks',
      title: 'List webhooks',
      annotations: { title: 'List webhooks', readOnlyHint: true },
    });
  });
});

describe('the hosted default (core) toolsets, as the Connectors Directory reviews them', () => {
  const { tools } = selectTools(undefined, 'core');

  it('serves a bounded number of tools', () => {
    // 684 on 2026-11-30. Reviewers may push back on very large tool counts: raise this only on purpose.
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.length).toBeLessThanOrEqual(700);
  });

  it('every tool has a title and either readOnlyHint true or an explicit destructiveHint', () => {
    const missing = tools
      .map(listedTool)
      .filter(
        (t) =>
          !t.title ||
          !t.annotations.title ||
          !(t.annotations.readOnlyHint === true || typeof t.annotations.destructiveHint === 'boolean'),
      )
      .map((t) => t.name);
    expect(missing).toEqual([]);
  });

  it('every tool name is 64 characters or fewer', () => {
    expect(tools.filter((t) => t.name.length > 64).map((t) => t.name)).toEqual([]);
  });

  it('serves no catch-all request tool that takes a method or a raw path', () => {
    const catchAll = tools.filter((t) => {
      const props = Object.keys(t.inputSchema.properties);
      return props.includes('method') || /(^|_)(api_request|raw_request|http_request|call_api)($|_)/.test(t.name);
    });
    expect(catchAll.map((t) => t.name)).toEqual([]);
  });
});

describe('every tool, whatever toolsets are chosen (?toolsets=all)', () => {
  it('has a title and a read-only or destructive hint', () => {
    const missing = ALL_TOOLS.map(listedTool)
      .filter(
        (t) => !t.title || !(t.annotations.readOnlyHint === true || typeof t.annotations.destructiveHint === 'boolean'),
      )
      .map((t) => t.name);
    expect(missing).toEqual([]);
  });
});

/** The three hints OpenAI's app directory requires as explicit booleans on every tool. */
const REQUIRED_HINTS = ['readOnlyHint', 'destructiveHint', 'openWorldHint'] as const;
const lacksAHint = (t: { annotations: object }) =>
  REQUIRED_HINTS.some((k) => typeof (t.annotations as Record<string, unknown>)[k] !== 'boolean');

describe('explicit readOnlyHint, destructiveHint and openWorldHint (OpenAI app directory)', () => {
  it('every tool in tools/list carries all three as booleans', () => {
    expect(
      ALL_TOOLS.map(listedTool)
        .filter(lacksAHint)
        .map((t) => t.name),
    ).toEqual([]);
    expect(
      selectTools(undefined, 'core')
        .tools.map(listedTool)
        .filter(lacksAHint)
        .map((t) => t.name),
    ).toEqual([]);
  });

  it('the check fails a tool that lacks one', () => {
    expect(lacksAHint({ annotations: { readOnlyHint: true, destructiveHint: false } })).toBe(true);
    expect(lacksAHint({ annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } })).toBe(
      false,
    );
  });

  const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));
  const openWorld = (name: string) => toolAnnotations(byName.get(name)!).openWorldHint;

  it("the seller's own data and accounts are closed-world, publishing to their marketplaces included", () => {
    for (const name of ['list_listings', 'list_inventory', 'list_orders', 'list_conversations', 'search', 'delist']) {
      expect(openWorld(name), name).toBe(false);
    }
    for (const name of ['list_categories', 'search_brands', 'list_countries'])
      expect(openWorld(name), name).toBe(false);
  });

  it('public market, catalogue, comps and URL imports are open-world', () => {
    for (const name of [
      'sold_comps',
      'browse_crossly_market',
      'lookup_crossly_offers',
      'stockx_catalog',
      'search_catalog',
      'get_public_seller_profile',
      'import_listing_by_url',
      'comp_watchlist_scrape',
    ]) {
      expect(openWorld(name), name).toBe(true);
    }
  });

  it('a write is open-world only by name, and an own-data slice of a public family is not', () => {
    for (const t of ALL_TOOLS) {
      const a = toolAnnotations(t);
      if (a.openWorldHint && !a.readOnlyHint) expect(OPEN_WORLD_TOOLS.has(t.name), t.name).toBe(true);
    }
    expect(openWorld('get_vault_markets_vault_worth')).toBe(false); // /worth/vault: the caller's own vault
    expect(openWorld('get_my_spatial_streets')).toBe(false); // /mine
  });

  it('every named open-world tool and every open-world route family is real', () => {
    for (const name of OPEN_WORLD_TOOLS) expect(byName.has(name), name).toBe(true);
    const routes = ALL_TOOLS.flatMap((t) => toolRoutes(t));
    for (const re of OPEN_WORLD_READ_ROUTES)
      expect(
        routes.some((r) => re.test(r)),
        String(re),
      ).toBe(true);
  });
});

describe('toolErrorText', () => {
  it("carries the API's status, code, details and correlation id", () => {
    const err = Object.assign(new Error('Title is required'), {
      status: 400,
      code: 'validation_error',
      details: { field: 'title' },
      correlationId: 'req-1',
    });
    expect(toolErrorText(err)).toBe(
      'Title is required (HTTP 400, code validation_error)\nDetails: {"field":"title"}\nCorrelation ID: req-1',
    );
  });

  it('keeps a plain error as is and never answers with an empty string', () => {
    expect(toolErrorText(new Error('platform is required'))).toBe('platform is required');
    expect(toolErrorText(new Error(''))).toBe('The tool failed without an error message.');
    expect(toolErrorText(undefined)).toBe('The tool failed without an error message.');
  });
});
