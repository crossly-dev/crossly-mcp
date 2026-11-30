/**
 * The ONE test that imports the whole registry (2,250+ tools).
 *
 * Registration was asserted per feature: 41 `*-tools.test.ts` files each
 * imported `../registry.js` to check that their own tools were in it once,
 * several with 60 s overrides to cover that import in an isolated worker. That
 * is one global invariant copied 41 times, so it lives here once:
 *
 *   1. every tool name in ALL_TOOLS is unique, and
 *   2. every ToolDef array exported by any module under src/tools/ is in
 *      ALL_TOOLS, tool for tool (a module whose array never reached
 *      registry.ts is a feature no agent can call, and nothing else notices).
 *
 * The per-feature files test their own module only. The description rules for
 * every tool follow below, on the same import.
 */
// select-tests: walks packages/mcp/src/tools
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { configureClient } from '../api.js';
import { INPUT_SCHEMAS } from '../generated/input-schemas.js';
import { matchOperation, type OperationMethod, OPERATIONS } from '../generated/operations.js';
import { DEPRECATED_PREFIX, MOVED_TO_BUYER_MCP } from '../deprecations.js';
import { ALL_TOOLS } from '../registry.js';
import type { ToolDef } from '../tools/types.js';
import { TOOLSET_GROUPS } from '../toolset-groups.js';
import { DEFAULT_CORE, selectTools, TOOLSET_NAMES, UnknownToolsetError } from '../toolsets.js';

function isToolDef(v: unknown): v is ToolDef {
  const t = v as Partial<ToolDef> | null;
  return typeof t === 'object' && t !== null && typeof t.name === 'string' && typeof t.handler === 'function';
}

/** Every module under src/tools, eagerly: the registry imports them all anyway. */
const TOOL_MODULES = import.meta.glob<Record<string, unknown>>('../tools/**/*.ts', { eager: true });

describe('registry integrity', () => {
  it('has a unique name for every tool', () => {
    const seen = new Map<string, number>();
    for (const t of ALL_TOOLS) seen.set(t.name, (seen.get(t.name) ?? 0) + 1);
    const dupes = [...seen].filter(([, n]) => n > 1).map(([name, n]) => `${name} x${n}`);
    expect(dupes, `tool names registered more than once:\n  ${dupes.join('\n  ')}`).toEqual([]);
  });

  it('registers every tool array exported under src/tools', () => {
    const registered = new Set(ALL_TOOLS);
    const missing: string[] = [];
    let arrays = 0;
    for (const [file, mod] of Object.entries(TOOL_MODULES)) {
      for (const [exported, value] of Object.entries(mod)) {
        if (!Array.isArray(value) || value.length === 0 || !value.every(isToolDef)) continue;
        arrays++;
        for (const t of value) if (!registered.has(t)) missing.push(`${file} ${exported}: ${t.name}`);
      }
    }
    // A glob that matched nothing would pass vacuously.
    expect(arrays).toBeGreaterThan(200);
    expect(
      missing,
      `tools exported but not in ALL_TOOLS (add the array to registry.ts):\n  ${missing.join('\n  ')}`,
    ).toEqual([]);
  });
});

/**
 * Toolsets (toolsets.ts): a narrowed server must never silently lose a domain, so every registered tool is filed
 * under exactly one toolset in toolset-groups.ts, and `all` is the registry, tool for tool.
 */
describe('toolsets', () => {
  it('files every registered tool under exactly one toolset', () => {
    const where = new Map<ToolDef, string[]>();
    for (const name of TOOLSET_NAMES) {
      for (const t of TOOLSET_GROUPS[name].flat()) where.set(t, [...(where.get(t) ?? []), name]);
    }
    const unfiled = ALL_TOOLS.filter((t) => !where.has(t)).map((t) => t.name);
    const twice = [...where].filter(([, sets]) => sets.length > 1).map(([t, sets]) => `${t.name}: ${sets.join(', ')}`);
    const stray = [...where.keys()].filter((t) => !ALL_TOOLS.includes(t)).map((t) => t.name);
    expect(unfiled, `tools in no toolset (file their domain in toolset-groups.ts):\n  ${unfiled.join('\n  ')}`).toEqual(
      [],
    );
    expect(twice, 'tools in more than one toolset').toEqual([]);
    expect(stray, 'toolset tools missing from the registry').toEqual([]);
  });

  it('`all` serves the whole registry; absent spec is the fallback', () => {
    expect(selectTools('all', 'core').tools).toHaveLength(ALL_TOOLS.length);
    expect(selectTools(undefined, 'all').tools).toHaveLength(ALL_TOOLS.length);
    expect(selectTools('', 'core').toolsets).toEqual([...DEFAULT_CORE]);
  });

  it('keeps the hosted default small enough for a client to load', () => {
    const core = selectTools('core', 'all').tools.length;
    expect(core).toBeGreaterThan(50);
    expect(core).toBeLessThan(ALL_TOOLS.length / 3);
  });

  it('combines names, ignores case and spaces, and refuses an unknown one', () => {
    const { toolsets } = selectTools(' Orders , listings,orders', 'all');
    expect(toolsets).toEqual(['listings', 'orders']);
    expect(() => selectTools('listings,lisstings', 'all')).toThrow(UnknownToolsetError);
    expect(() => selectTools('listings,lisstings', 'all')).toThrow(/lisstings.*Valid: core, all, listings/);
  });
});

/**
 * Tool argument descriptions — a ratchet, not a clean bill of health.
 *
 * ── WHY THIS IS NOT ALL-OR-NOTHING ───────────────────────────────────
 * 374 of 771 arguments across 149 of the 287 tools had no description when
 * this was written. Failing the build on all of them would mean either
 * disabling the check or writing 374 descriptions in one sitting, and both of
 * those produce worse descriptions than doing it gradually.
 *
 * So: a recorded baseline that may only go DOWN, plus zero tolerance on the
 * category where a guess is actually expensive.
 *
 * For an MCP tool the description IS the interface. An undescribed argument is
 * one the model infers from the name, and it infers confidently.
 */

interface Prop {
  description?: string;
  type?: unknown;
  enum?: unknown[];
}

function undescribed(): Array<{ tool: string; prop: string; spec: Prop }> {
  const out: Array<{ tool: string; prop: string; spec: Prop }> = [];
  for (const tool of ALL_TOOLS) {
    for (const [prop, spec] of Object.entries(tool.inputSchema.properties ?? {})) {
      if (!(spec as Prop)?.description) out.push({ tool: tool.name, prop, spec: spec as Prop });
    }
  }
  return out;
}

/**
 * Anything that carries an amount of money.
 *
 * Zero tolerance, because the API mixes units: `original_price` is
 * decimal(10,2) DOLLARS while `original_price_cents` is an integer of CENTS.
 * A name alone does not settle it, and the wrong guess is a 100x error in a
 * number that becomes somebody's asking price.
 */
const MONEY_NAME = /cents$|price|amount|cost|fee|payout|total|balance/i;
/**
 * Names that match MONEY_NAME but carry no amount: `priceVisibility` is WHO sees prices (an enum), not a price;
 * `balanceNetDays` is a payment term in DAYS (how long the balance invoice gives the buyer), not a balance;
 * `pointsCost` is a number of loyalty POINTS (save_loyalty_reward), not money; `payoutMethod` is HOW a consignor is paid
 * (manual or a Stripe transfer, an enum), not an amount.
 */
const NOT_AN_AMOUNT = /visibility$|days$|^pointsCost$|^payoutMethod$/i;
const MONEY = { test: (prop: string) => MONEY_NAME.test(prop) && !NOT_AN_AMOUNT.test(prop) };

describe('money arguments always state their unit', () => {
  it('has no undescribed money field', () => {
    const offenders = undescribed()
      .filter((u) => MONEY.test(u.prop))
      .map((u) => `${u.tool}.${u.prop}`);

    expect(offenders, `money arguments with no unit stated:\n  ${offenders.join('\n  ')}`).toEqual([]);
  });

  it('says DOLLARS or CENTS, not just "price"', () => {
    // A description that repeats the field name is not a description. The one
    // thing a caller cannot infer is the unit, so require it explicitly.
    const vague: string[] = [];
    for (const tool of ALL_TOOLS) {
      for (const [prop, spec] of Object.entries(tool.inputSchema.properties ?? {})) {
        const desc = (spec as Prop)?.description;
        if (!desc || !MONEY.test(prop)) continue;
        if (!/dollar|cent|USD|currency|percent|%/i.test(desc)) {
          vague.push(`${tool.name}.${prop}`);
        }
      }
    }
    expect(vague, `money arguments whose description never names a unit:\n  ${vague.join('\n  ')}`).toEqual([]);
  });
});

describe('description coverage ratchet', () => {
  /**
   * Baseline measured 2026-09-22, after describing the 73 Trade Block,
   * Proof-of-Demand production and NFT-market arguments that merging
   * feat/trade-nft-production brought in.
   *
   * ── The case this guard exists for, twice now ─────────────────────
   * The previous note recorded three branches that were each green alone
   * and only breached the ratchet combined. This was the same shape and
   * worse: 72 undescribed arguments landed at once, and with them a
   * `priceCents`, a `cashCents` and seven `actual*Cents` PO lines with
   * no unit stated anywhere — in a codebase that mixes decimal DOLLARS
   * and integer CENTS in adjacent columns. Nothing about the merge was
   * wrong; the arguments were simply never written down, which is the
   * only failure mode this file can see and the reason it is a ratchet
   * rather than a one-time cleanup.
   *
   * This number may only go DOWN. If a change adds undescribed arguments the
   * test fails; if it describes some, lower the baseline in the same commit.
   */
  /**
   * Driven to ZERO. Every argument of every tool now carries a description
   * derived from the v1 route's own zod schema, so this is no longer a
   * ratchet to pay down but a floor to hold: any new undescribed argument
   * fails the build.
   */
  const BASELINE = 0;

  it(`has no more than ${BASELINE} undescribed arguments`, () => {
    const count = undescribed().length;
    expect(
      count,
      count > BASELINE
        ? `${count - BASELINE} newly undescribed argument(s). Describe them — for an ` +
            'MCP tool the description is the interface.'
        : '',
    ).toBeLessThanOrEqual(BASELINE);
  });

  it('reminds us to lower the baseline when it improves', () => {
    const count = undescribed().length;
    expect(count, `Coverage improved to ${count}. Lower BASELINE in this file to lock it in.`).toBeGreaterThanOrEqual(
      BASELINE - 5,
    );
  });
});

describe('enums explain their values', () => {
  it('lists how many enum arguments still need prose', () => {
    // Was a tolerated count on the argument that an enum at least tells the
    // model what is legal. It is now zero: knowing the legal values is not the
    // same as knowing what they MEAN, which is what an agent has to choose on.
    const bare = undescribed().filter((u) => Array.isArray(u.spec.enum));
    expect(bare.length).toBeLessThanOrEqual(0);
  });
});

/**
 * Tools against the routes they wrap: the generated operation table and input schemas
 * (src/generated/, from the published OpenAPI the API emits from its route schemas).
 *
 * A tool that declares `operation` is checked three ways:
 *   1. the handler, called with its required arguments, sends exactly one request, and the router would
 *      send that request to the declared operation (so the annotation cannot lie about the route);
 *   2. its argument schema stays inside the route's: an enum value the route rejects, a minimum below the
 *      route's or a maximum above it is a call the agent is invited to make and the API answers 400;
 *   3. a non-path argument the route requires is required in the tool too.
 *
 * A route whose schema is not published yet (`{ properties: {} }`) checks nothing in 2-3; the tool's
 * hand-written schema is then the only description and stays the source. A tool that picks one of several
 * routes from its arguments (an `action` or a `kind`) declares no operation.
 */
type Json = Record<string, unknown>;

function sampleArg(name: string, spec: unknown): unknown {
  const s = (spec ?? {}) as Json;
  if (Array.isArray(s.enum)) return s.enum[0];
  if (s.default !== undefined) return s.default;
  const type = Array.isArray(s.type) ? s.type[0] : s.type;
  if (type === 'integer' || type === 'number') return typeof s.minimum === 'number' ? s.minimum : 1;
  if (type === 'boolean') return true;
  if (type === 'array') return [];
  if (type === 'object') return {};
  return `s_${name}`;
}

describe('tools agree with the operations they wrap', () => {
  const declared = ALL_TOOLS.filter((t) => t.operation);

  it('declares an operation on nearly every tool', () => {
    // 2,733 of 2,918 at the time of writing; the rest pick a route from their arguments or call a buyer route.
    expect(declared.length).toBeGreaterThan(2700);
  });

  it('names only operations that exist', () => {
    const unknown = declared
      .filter((t) => !(t.operation! in OPERATIONS) || !(t.operation! in INPUT_SCHEMAS))
      .map((t) => `${t.name}: ${t.operation}`);
    expect(unknown).toEqual([]);
  });

  it('calls the declared operation', async () => {
    const sent: Array<{ method: string; path: string }> = [];
    configureClient({
      raw: {
        request: async (r: { method: string; path: string }) => {
          sent.push({ method: r.method, path: r.path });
          return {};
        },
      },
    } as unknown as Parameters<typeof configureClient>[0]);
    const wrong: string[] = [];
    for (const t of declared) {
      const props = t.inputSchema.properties ?? {};
      const args: Json = {};
      for (const k of t.inputSchema.required ?? []) args[k] = sampleArg(k, props[k]);
      sent.length = 0;
      try {
        await t.handler(args);
      } catch (e) {
        wrong.push(`${t.name}: threw ${String((e as Error)?.message ?? e).slice(0, 80)}`);
        continue;
      }
      const hit = sent.map((r) => matchOperation(OPERATIONS, r.method as OperationMethod, r.path) ?? `${r.method} ${r.path}`);
      if (hit.length !== 1 || hit[0] !== t.operation) wrong.push(`${t.name}: declares ${t.operation}, sent ${hit.join(', ') || 'nothing'}`);
    }
    expect(wrong, `tools whose handler does not call their operation:\n  ${wrong.join('\n  ')}`).toEqual([]);
  });

  it('offers no argument value the route rejects', () => {
    const out: string[] = [];
    for (const t of declared) {
      const op = OPERATIONS[t.operation!];
      const route = INPUT_SCHEMAS[t.operation!];
      if (!op || !route) continue;
      const props = (t.inputSchema.properties ?? {}) as Record<string, Json>;
      const required = new Set(t.inputSchema.required ?? []);
      for (const [k, r] of Object.entries(route.properties as Record<string, Json>)) {
        const a = props[k];
        if (!a || typeof a !== 'object' || !r || typeof r !== 'object') continue;
        if (Array.isArray(a.enum) && Array.isArray(r.enum)) {
          const extra = a.enum.filter((v) => !(r.enum as unknown[]).includes(v));
          if (extra.length) out.push(`${t.name}.${k}: enum ${JSON.stringify(extra)} not accepted by ${t.operation}`);
        }
        for (const f of ['minimum', 'minLength'] as const)
          if (typeof r[f] === 'number' && typeof a[f] === 'number' && (a[f] as number) < (r[f] as number))
            out.push(`${t.name}.${k}: ${f} ${a[f]} below the route's ${r[f]}`);
        for (const f of ['maximum', 'maxLength'] as const)
          if (typeof r[f] === 'number' && typeof a[f] === 'number' && (a[f] as number) > (r[f] as number))
            out.push(`${t.name}.${k}: ${f} ${a[f]} above the route's ${r[f]}`);
      }
      for (const k of route.required ?? [])
        if (k in props && !required.has(k) && !op.pathParams.includes(k))
          out.push(`${t.name}.${k}: required by ${t.operation}, optional in the tool`);
    }
    expect(out, `tool schemas that disagree with their route:\n  ${out.join('\n  ')}`).toEqual([]);
  });
});

/**
 * The buyer server's tool names, read as source text (as the CLI generator and
 * scripts/developer-platform read tool names): @crossly/buyer-mcp is not a
 * dependency of this package, and its registry imports @crossly/buyer-sdk.
 * Absent in a mirror of this package alone, where there is nothing to collide.
 */
const BUYER_TOOLS_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'buyer-mcp', 'src', 'tools');

function buyerMcpToolNames(): Set<string> {
  const names = new Set<string>();
  for (const file of readdirSync(BUYER_TOOLS_DIR)) {
    if (!file.endsWith('.ts') || file === 'types.ts') continue;
    for (const m of readFileSync(join(BUYER_TOOLS_DIR, file), 'utf8').matchAll(/^\s+name:\s*'([a-z0-9_]+)'/gm)) {
      names.add(m[1]!);
    }
  }
  return names;
}

describe.skipIf(!existsSync(BUYER_TOOLS_DIR))('no tool name in both MCP servers', () => {
  // A host that loads @crossly/mcp and @crossly/buyer-mcp side by side gets one flat tool list. A name both
  // define is a collision; it used to happen 22 times, each on a DIFFERENT endpoint (get_my_home was
  // /v1/homes/mine here and the buyer home there). The only shared names allowed are this server's
  // deprecated copies, for the one release they stay (src/deprecations.ts).
  const buyer = buyerMcpToolNames();

  it('reads the buyer server', () => {
    expect(buyer.size).toBeGreaterThan(150);
  });

  it('defines no live tool whose name the buyer server also defines', () => {
    const clashes = ALL_TOOLS.filter((t) => buyer.has(t.name) && !t.description.startsWith(DEPRECATED_PREFIX)).map(
      (t) => t.name,
    );
    expect(
      clashes,
      `tool names defined by both servers (rename this side, keep the old name as a deprecatedAliases entry):\n  ${clashes.join('\n  ')}`,
    ).toEqual([]);
  });

  it('marks every moved buyer tool deprecated, naming a buyer tool that exists', () => {
    const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));
    for (const [name, replacement] of Object.entries(MOVED_TO_BUYER_MCP)) {
      const tool = byName.get(name);
      expect(tool, `${name} is listed as moved but is not in this registry`).toBeDefined();
      expect(tool!.description.startsWith(`${DEPRECATED_PREFIX}: moved to @crossly/buyer-mcp`), name).toBe(true);
      for (const target of replacement.split(' / ')) expect(buyer.has(target), `${name} -> ${target}`).toBe(true);
    }
  });

  it('keeps each renamed tool callable under its old name, on the same handler', () => {
    const aliases = ALL_TOOLS.filter((t) => t.description.startsWith(`${DEPRECATED_PREFIX}: renamed to`));
    expect(aliases.length).toBe(22);
    const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));
    for (const alias of aliases) {
      const target = /renamed to `([a-z0-9_]+)`/.exec(alias.description)![1]!;
      expect(byName.get(target)?.handler, alias.name).toBe(alias.handler);
      expect(byName.get(target)?.inputSchema, alias.name).toBe(alias.inputSchema);
    }
  });

  it('leaves the spending buyer tools here, undeprecated (buyer-mcp never spends)', () => {
    const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));
    for (const name of ['buy_listing', 'bid_on_auction', 'set_buyer_checkout_controls', 'tip_seller', 'packs']) {
      expect(byName.get(name)?.description.startsWith(DEPRECATED_PREFIX), name).toBe(false);
      expect(buyer.has(name), name).toBe(false);
    }
  });
});
