/**
 * Tool annotations (src/annotations.ts): every tool carries a title and a read-only or destructive hint (Anthropic's
 * Connectors Directory requirement), reads are marked read-only so MCP clients run them without a prompt, every write
 * is destructive unless it only adds a record, and nothing that writes is ever called read-only. Every tool also
 * carries readOnlyHint, destructiveHint and openWorldHint as explicit booleans (OpenAI's ChatGPT app directory
 * requirement), and openWorldHint is true for anything that reaches a marketplace or a third-party system.
 */
import { describe, expect, it } from 'vitest';

import {
  annotationsForMethod,
  listedTool,
  MANUAL_ANNOTATIONS,
  methodFromSource,
  OPEN_WORLD_READ_ROUTES,
  OPEN_WORLD_ROUTES,
  OPEN_WORLD_TOOLS,
  OPEN_WORLD_WRITE_ROUTES,
  titleFromName,
  toolAnnotations,
  toolMethod,
  toolRoutes,
} from '../annotations.js';
import { directoryExclusion, generatesImages, movesMoney } from '../directory.js';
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
    expect(annotationsForMethod('PUT')).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: true });
    expect(annotationsForMethod('POST')).toEqual({ readOnlyHint: false, destructiveHint: true });
    expect(annotationsForMethod('PATCH')).toEqual({ readOnlyHint: false, destructiveHint: true });
    expect(annotationsForMethod(null)).toBeUndefined();
  });
});

describe('titleFromName', () => {
  it('sentence-cases the name and keeps acronyms', () => {
    expect(titleFromName('bulk_delist_listings')).toBe('Bulk delist listings');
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
      // A manual READ may be a POST that writes nothing (a preview taking a long id list as its body).
      if (MANUAL_ANNOTATIONS[t.name]) continue;
      if (t.operation && opMethod(t.operation)) expect(opMethod(t.operation), t.name).toBe('GET');
      expect(toolMethod(t), t.name).toBe('GET');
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

  it('irreversible and money-moving writes are destructive', () => {
    for (const name of [
      'delist',
      'refund_order',
      'respond_to_offer',
      'order_label',
      'cancel_order',
      'bulk_delist_listings',
    ]) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    }
  });

  it('every write that changes an existing record is destructive; only pure additions are not', () => {
    // Overwrite, re-price, stock, bulk change, settings, policies, confirm / undo an event, import over data.
    for (const name of [
      'update_listing',
      'update_inventory_item',
      'set_listing_site_price',
      'adjust_stock',
      'bulk_set_inventory_quantity',
      'bulk_update_listings',
      'bulk_update_listing_rows',
      'rename_listing_tag',
      'set_general_policies',
      'update_policy_preset',
      'update_inbox_settings',
      'confirm_detected_event',
      'undo_detected_event',
      'import_inventory_csv',
      'approve_reprice_event',
      'update_return',
    ]) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    }
    for (const name of ['create_inventory_item', 'create_saved_view', 'add_expense', 'create_detection_rule']) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    }
    // Nothing named like a change slips through as additive.
    for (const t of ALL_TOOLS) {
      const a = toolAnnotations(t);
      if (!a.readOnlyHint && !a.destructiveHint && !MANUAL_ANNOTATIONS[t.name]) {
        expect(t.name, 'an additive write named like a change').not.toMatch(
          /^(update|set|edit|rename|replace|reset|apply|confirm|undo|import|move|adjust|reorder)_/,
        );
      }
    }
  });

  it('GETs with a side effect are not read-only; action-switch reads were split from their writes', () => {
    for (const name of ['order_platform_label_state', 'order_whatnot_shipment', 'conversation_messages']) {
      expect(toolAnnotations(byName.get(name)!).readOnlyHint, name).toBe(false);
    }
    for (const name of ['reprice_events', 'policy_returns', 'list_detection_rules', 'get_detection_rule']) {
      expect(toolAnnotations(byName.get(name)!).readOnlyHint, name).toBe(true);
      expect(Object.keys(byName.get(name)!.inputSchema.properties), name).not.toContain('action');
    }
  });

  it('a tool that writes files on the machine is never read-only, whatever its API call is', () => {
    const writers = ALL_TOOLS.filter((t) => /\b(?:writeFile|appendFile|mkdir|rmdir|unlink|copyFile)\)?\(/.test(t.handler.toString())); // `\)?`: the runner rewrites an imported call to `(0, mod.writeFile)(…)`
    expect(writers.map((t) => t.name)).toContain('scaffold_world_game');
    for (const tool of writers) expect(toolAnnotations(tool).readOnlyHint, tool.name).toBe(false);
    expect(toolAnnotations(ALL_TOOLS.find((t) => t.name === 'scaffold_world_game')!).destructiveHint).toBe(false);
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

describe('the hosted default (directory), as the Connectors Directory reviews it', () => {
  const { toolsets, tools } = selectTools(undefined, 'directory');

  it('is the directory toolset and serves a bounded number of tools', () => {
    expect(toolsets).toEqual(['directory']);
    // 93 on 2026-12-28 (149 before the directory refused the list at 197 KB: its limit is 120 KB; 273 before the
    // refusal of 2026-12-16). Raise this only on purpose: directory-size.test.ts holds the bytes.
    expect(tools.length).toBeGreaterThan(80);
    expect(tools.length).toBeLessThanOrEqual(110);
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
  });

  it('keeps the everyday seller tools', () => {
    const names = new Set(tools.map((t) => t.name));
    for (const name of [
      'list_listings',
      'crosspost_listing',
      'delist',
      'list_inventory',
      'list_orders',
      'submit_tracking',
      'list_conversations',
      'respond_to_offer',
      'list_sales',
      'get_analytics_overview',
    ]) {
      expect(names.has(name), name).toBe(true);
    }
  });

  it('serves no tool that mixes reads and writes', () => {
    const mixed = tools.filter((t) => toolMethod(t) === null && MANUAL_ANNOTATIONS[t.name]?.readOnlyHint !== true);
    expect(mixed.map((t) => t.name)).toEqual([]);
    const names = new Set(tools.map((t) => t.name));
    for (const name of [
      'own_marketplace_app',
      'card_breaks_seller',
      'manage_variation_group',
      'reprice_assign',
      'carrier_pickup',
      'scan_forms',
      'save_offer_rules',
    ]) {
      expect(names.has(name), name).toBe(false);
    }
  });

  it('serves no tool that moves money', () => {
    expect(tools.filter((t) => movesMoney(t)).map((t) => t.name)).toEqual([]);
    const names = new Set(tools.map((t) => t.name));
    for (const name of [
      'refund_order',
      'issue_refund',
      'pay_restock_order_with_funding',
      'purchase_production_unit',
      'order_label',
      'order_platform_label_purchase',
      'buy_return_label',
      'orders_ship_groups_buy_label',
      'order_whatnot_generate_label',
      'buy_pickup_point_label',
      'reserve_grading_slot',
    ]) {
      expect(names.has(name), name).toBe(false);
    }
  });

  it('serves no AI image generation', () => {
    expect(tools.filter((t) => generatesImages(t)).map((t) => t.name)).toEqual([]);
    expect(tools.map((t) => t.name)).not.toContain('generate_listing_image');
  });

  it('every tool it serves passes directoryExclusion, and the money and image rules catch the known tools', () => {
    expect(tools.filter((t) => directoryExclusion(t) !== null).map((t) => t.name)).toEqual([]);
    const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));
    expect(directoryExclusion(byName.get('refund_order')!)).toBe('moves_money');
    expect(directoryExclusion(byName.get('order_label')!)).toBe('moves_money');
    expect(directoryExclusion(byName.get('generate_listing_image')!)).toBe('generates_images');
    expect(directoryExclusion(byName.get('reprice_assign')!)).toBe('mixed_read_write');
    expect(movesMoney(byName.get('list_orders')!)).toBe(false);
  });

  it('?toolsets=core and ?toolsets=all are unchanged', () => {
    expect(selectTools('core', 'directory').tools.map((t) => t.name)).toContain('refund_order');
    expect(selectTools('all', 'directory').tools).toHaveLength(ALL_TOOLS.length);
    expect(selectTools('directory,storefront', 'core').toolsets[0]).toBe('directory');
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

  it("the seller's own data inside Crossly is closed-world", () => {
    for (const name of ['list_listings', 'list_inventory', 'list_orders', 'list_conversations', 'search']) {
      expect(openWorld(name), name).toBe(false);
    }
    for (const name of ['list_categories', 'search_brands', 'list_countries'])
      expect(openWorld(name), name).toBe(false);
    for (const name of ['update_inventory_item', 'bulk_tag_listings', 'bulk_hard_delete_listings', 'create_saved_view'])
      expect(openWorld(name), name).toBe(false);
  });

  it('anything that reaches a connected marketplace or a third-party system is open-world', () => {
    for (const name of [
      // Marketplaces: publish, crosspost, relist, delist, live updates, prices, stock, imports, labels, accounts.
      'crosspost_listing',
      'delist',
      'update_listing',
      'bulk_relist_listings',
      'bulk_crosspost_listings',
      'bulk_delist_listings',
      'bulk_delete_listings',
      'bulk_update_listings',
      'set_listing_site_price',
      'approve_reprice_event',
      'adjust_stock',
      'bulk_set_inventory_quantity',
      'start_import',
      'import_order_history',
      'order_label',
      'submit_tracking',
      'order_platform_label_state',
      'connect_platform',
      'refresh_account_status',
      'oauth_init_url',
      // Third-party integrations: email / IMAP, CRM, AI key tests, print / mail, design tools, scrapes.
      'imap_test',
      'check_email_connection',
      'create_crm_integration',
      'test_new_ai_key',
      'test_print_mail_key',
      'import_design',
      'comp_watchlist_scrape',
      // Buyers.
      'reply_to_conversation',
      'message_buyer',
    ]) {
      expect(openWorld(name), name).toBe(true);
    }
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
    ]) {
      expect(openWorld(name), name).toBe(true);
    }
  });

  it('an own-data slice of a public family is not open-world', () => {
    expect(openWorld('get_vault_markets_vault_worth')).toBe(false); // /worth/vault: the caller's own vault
    expect(openWorld('get_my_spatial_streets')).toBe(false); // /mine
  });

  it('every named open-world tool and every open-world route family is real', () => {
    for (const name of OPEN_WORLD_TOOLS) expect(byName.has(name), name).toBe(true);
    const routes = ALL_TOOLS.flatMap((t) => toolRoutes(t));
    for (const re of [...OPEN_WORLD_READ_ROUTES, ...OPEN_WORLD_ROUTES, ...OPEN_WORLD_WRITE_ROUTES])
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
