/**
 * Tool annotations (src/annotations.ts): buyer reads are read-only, nothing named like a write is, and every tool
 * carries readOnlyHint, destructiveHint and openWorldHint as explicit booleans (OpenAI's ChatGPT app directory).
 */
import { describe, expect, it } from 'vitest';

import {
  annotationsForMethod,
  listedTool,
  MANUAL_ANNOTATIONS,
  methodFromSource,
  OPEN_WORLD_READ_ROUTES,
  OPEN_WORLD_TOOLS,
  toolAnnotations,
  toolMethod,
  toolRoutes,
} from '../annotations.js';
import { ALL_TOOLS } from '../registry.js';

const REQUIRED_HINTS = ['readOnlyHint', 'destructiveHint', 'openWorldHint'] as const;
const lacksAHint = (t: { annotations?: object }) =>
  REQUIRED_HINTS.some((k) => typeof (t.annotations as Record<string, unknown> | undefined)?.[k] !== 'boolean');

describe('buyer tool annotations', () => {
  const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));

  it('reads the method from the handler', () => {
    expect(methodFromSource('(a) => apiGet("/v1/buyer/orders", a)')).toBe('GET');
    expect(methodFromSource('(a) => apiDelete(`/v1/buyer/wishlist/${a.id}`)')).toBe('DELETE');
    // A transformed module (vitest, a bundler) calls the import through its namespace.
    expect(methodFromSource('() => (0, __vi_import_0__.apiGet)("/v1/buyer/profile")')).toBe('GET');
    expect(methodFromSource('async (a) => { await apiGet("/x"); return apiPost("/y", a); }')).toBeNull();
  });

  it('marks most of the registry read-only, never a write-named tool', () => {
    const readOnly = ALL_TOOLS.filter((t) => toolAnnotations(t).readOnlyHint === true);
    expect(readOnly.length).toBeGreaterThan(ALL_TOOLS.length / 4);
    for (const t of readOnly) {
      expect(t.name).not.toMatch(/^(delete|remove|create|cancel|add|place)_/);
      if (!MANUAL_ANNOTATIONS[t.name]) expect(toolMethod(t), t.name).toBe('GET');
    }
  });

  it('every tool the derivation cannot classify is decided by hand, and every manual entry is a real tool', () => {
    const undecided = ALL_TOOLS.filter((t) => annotationsForMethod(toolMethod(t)) === undefined)
      .map((t) => t.name)
      .filter((name) => !MANUAL_ANNOTATIONS[name]);
    expect(undecided, 'classify these in MANUAL_ANNOTATIONS (src/annotations.ts)').toEqual([]);
    for (const name of Object.keys(MANUAL_ANNOTATIONS)) expect(byName.has(name), name).toBe(true);
  });

  it('deletes and spends are destructive', () => {
    for (const name of ['remove_from_my_cart', 'delete_buyer_monitor', 'redeem_gift_card', 'act_on_order']) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    }
    expect(toolAnnotations(byName.get('add_to_my_cart')!)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
  });

  it('every write is destructive unless it only adds a record or computes an answer', () => {
    for (const name of ['update_my_home', 'set_my_default_card', 'update_company', 'offer_on_listing']) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    }
    for (const name of ['create_my_wishlist', 'add_to_my_wishlist', 'quote_my_cart', 'create_buyer_monitor']) {
      expect(toolAnnotations(byName.get(name)!), name).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    }
    for (const t of ALL_TOOLS) {
      const a = toolAnnotations(t);
      if (!a.readOnlyHint && !a.destructiveHint && !MANUAL_ANNOTATIONS[t.name]) {
        expect(t.name, 'an additive write named like a change').not.toMatch(/^(update|set|edit|rename|replace|remove)_/);
      }
    }
  });

  it('every tool in tools/list carries all three hints as booleans', () => {
    expect(
      ALL_TOOLS.map(listedTool)
        .filter(lacksAHint)
        .map((t) => t.name),
    ).toEqual([]);
    expect(lacksAHint({ annotations: { readOnlyHint: true, destructiveHint: false } })).toBe(true);
    expect(lacksAHint({})).toBe(true);
  });

  it('the public marketplace is open-world; the cart, orders and wishlists are not', () => {
    const openWorld = (name: string) => toolAnnotations(byName.get(name)!).openWorldHint;
    for (const name of ['search_catalog', 'browse_catalog', 'get_catalog_listing', 'find_cheapest_anywhere']) {
      expect(openWorld(name), name).toBe(true);
    }
    for (const name of [
      'get_my_cart',
      'add_to_my_cart',
      'list_my_purchases',
      'list_my_wishlists',
      'offer_on_listing',
    ]) {
      expect(openWorld(name), name).toBe(false);
    }
  });

  it('a write is open-world only by name, and every open-world name and route family is real', () => {
    for (const t of ALL_TOOLS) {
      const a = toolAnnotations(t);
      if (a.openWorldHint && !a.readOnlyHint) expect(OPEN_WORLD_TOOLS.has(t.name), t.name).toBe(true);
    }
    for (const name of OPEN_WORLD_TOOLS) expect(byName.has(name), name).toBe(true);
    const routes = ALL_TOOLS.flatMap((t) => toolRoutes(t));
    for (const re of OPEN_WORLD_READ_ROUTES)
      expect(
        routes.some((r) => re.test(r)),
        String(re),
      ).toBe(true);
  });
});
