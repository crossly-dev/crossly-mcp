/**
 * The MCP Skills extension (`io.modelcontextprotocol/skills`, SEP-2640) on the hosted endpoint: workflow
 * instructions an agent can load next to the tools.
 *
 * The skills are plain Agent Skills folders in `packages/mcp/skills/<name>/` (a `SKILL.md` with `name` and
 * `description` front matter, plus any supporting files). The v2 SDK's catalog reads that folder once per process and
 * serves it: `skills/list`, `skills/get`, and each file through `resources/read` at `skill://<name>/<path>`. Every
 * manifest digest and size is computed from the bytes it serves, and a read is checked against the published entry.
 *
 * Declared the one way the spec allows: under `capabilities.extensions` of the `server/discover` result, which only
 * revision 2026-07-28 has (modern.ts). An `initialize` result never mentions it, and the older revisions have no
 * `skills/*` method.
 *
 * The skills are static and the same for every caller: nothing here reads an account.
 *
 * Wording rule for anything under `skills/`: it is public text an AI model reads. Name the tools and what the seller
 * sees; never describe how a marketplace is reached or imply a marketplace partnership.
 */
import { fileURLToPath } from 'node:url';

import type { SkillCatalog, SkillWarning } from '@modelcontextprotocol/server/ext/skills';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';

/** `packages/mcp/skills/`: one folder per skill. Beside `src/` in the monorepo (and beside `dist/` in a build). */
export const SKILLS_ROOT = fileURLToPath(new URL('../skills/', import.meta.url));

/** Skills change only with a deploy: a client may keep an entry for five minutes; shared caches may hold it. */
const SKILLS_CACHE_HINT = { ttlMs: 300_000, cacheScope: 'public' } as const;

/** Problems the catalog found while loading (a skill it had to skip, a file over the limits). Empty when healthy. */
export const skillWarnings: SkillWarning[] = [];

let catalog: Promise<SkillCatalog | null> | null = null;

/**
 * The skills catalog, loaded once per process; null when there is none to serve (the folder is absent, as in the
 * published npm package, or unreadable). A server without it simply does not declare the extension: the tools never
 * depend on a skill.
 */
export function skillsCatalog(): Promise<SkillCatalog | null> {
  catalog ??= loadSkills(SKILLS_ROOT, {
    cacheHint: SKILLS_CACHE_HINT,
    onWarning: (warning) => {
      skillWarnings.push(warning);
    },
  }).then(
    (loaded) => (loaded.entries.length > 0 ? loaded : null),
    () => null,
  );
  return catalog;
}
