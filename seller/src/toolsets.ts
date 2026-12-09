/**
 * Toolsets: serve a slice of the registry instead of all ~3,200 tools.
 *
 * Most MCP clients degrade (or refuse) past a few hundred tools: every tool's name, description and schema is sent
 * to the model on every turn. So both servers take a comma-separated list of toolset names:
 *
 *   stdio   `CROSSLY_TOOLSETS=listings,orders` or `--toolsets=listings,orders`   default: all
 *   hosted  `https://crossly.net/mcp?toolsets=listings,orders`                  default: directory
 *
 * `core` is the day-to-day reselling surface (DEFAULT_CORE below); `all` is everything; `directory` is the hosted
 * default, `core` trimmed and filtered to pass Anthropic's Connectors Directory review (directory.ts). The other
 * names are the keys of TOOLSET_GROUPS (toolset-groups.ts), where every tool domain is filed exactly once.
 */
import { directoryTools } from './directory.js';
import type { ToolDef } from './tools/types.js';
import { TOOLSET_GROUPS } from './toolset-groups.js';

export type ToolsetName = keyof typeof TOOLSET_GROUPS;

export const TOOLSET_NAMES = Object.keys(TOOLSET_GROUPS) as ToolsetName[];

/** A toolset a selection can report: a TOOLSET_GROUPS key, or the curated `directory` set. */
export type SelectedToolset = ToolsetName | 'directory';

/** What `core` expands to: list, stock, sell, ship, talk to buyers, read the numbers. */
export const DEFAULT_CORE: readonly ToolsetName[] = [
  'listings',
  'inventory',
  'orders',
  'marketplaces',
  'messaging',
  'analytics',
];

export class UnknownToolsetError extends Error {
  readonly unknown: string[];
  constructor(unknown: string[]) {
    super(
      `Unknown toolset${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}. ` +
        `Valid: core, all, ${TOOLSET_NAMES.join(', ')}, directory.`,
    );
    this.name = 'UnknownToolsetError';
    this.unknown = unknown;
  }
}

/**
 * The tools a toolset spec serves. `spec` is a comma-separated list (whitespace and case ignored); empty or absent
 * means `fallback`. Throws UnknownToolsetError on a name that is not a toolset, rather than silently serving less.
 */
export function selectTools(
  spec: string | undefined | null,
  fallback: 'all' | 'core' | 'directory',
): {
  toolsets: SelectedToolset[];
  tools: ToolDef[];
} {
  const names = (spec ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const wanted = names.length ? names : [fallback];
  const special = new Set(['all', 'core', 'directory']);
  const unknown = wanted.filter((n) => !special.has(n) && !(n in TOOLSET_GROUPS));
  if (unknown.length) throw new UnknownToolsetError(unknown);

  const picked = new Set<ToolsetName>();
  let directory = false;
  for (const n of wanted) {
    if (n === 'directory') directory = true;
    else if (n === 'all') TOOLSET_NAMES.forEach((t) => picked.add(t));
    else if (n === 'core') DEFAULT_CORE.forEach((t) => picked.add(t));
    else picked.add(n as ToolsetName);
  }
  const named = TOOLSET_NAMES.filter((t) => picked.has(t));
  const groups: ToolDef[][][] = named.map((t) => TOOLSET_GROUPS[t]);
  if (!directory) return { toolsets: named, tools: groups.flat(2) };
  // `directory` plus named toolsets: the directory's tools first, then each other tool once.
  const tools = [...directoryTools()];
  const seen = new Set(tools.map((t) => t.name));
  for (const t of groups.flat(2)) {
    if (seen.has(t.name)) continue;
    seen.add(t.name);
    tools.push(t);
  }
  return { toolsets: ['directory', ...named], tools };
}
