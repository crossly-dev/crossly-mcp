/**
 * MCP Apps (the MCP UI extension, SEP-1865; spec revision 2026-01-26): which tools have an interactive view, and the
 * metadata `tools/list` carries for them. A host that supports the extension reads `_meta.ui.resourceUri`, fetches
 * that `ui://` resource (views.ts) and renders it in a sandboxed iframe next to the tool result. A host that does not
 * ignores `_meta`, and the tool behaves exactly as before: the result's text is unchanged.
 *
 * A tool opts in with `view: '<name>'` on its ToolDef (tools/types.ts). Nothing else about the tool changes: name,
 * description, input schema and annotations are what they were (`__tests__/views.test.ts` holds that).
 *
 * This module is metadata only (a few strings), so annotations.ts can import it without loading the views' HTML.
 */

/** The views this server ships. The source of each is packages/mcp/views/src/<name>.ts. */
export const VIEW_NAMES = ['orders', 'listings', 'sales', 'today'] as const;
export type ToolView = (typeof VIEW_NAMES)[number];

/**
 * The legacy flat key for the same link. The spec deprecates it and asks hosts to read both; the SDK's own
 * `registerAppTool` writes both for older hosts, and so do we. (`RESOURCE_URI_META_KEY` in
 * @modelcontextprotocol/ext-apps; `__tests__/views.test.ts` holds this equal to the copy the views were built with.)
 */
export const LEGACY_RESOURCE_URI_META_KEY = 'ui/resourceUri';

/** `ui://crossly/<name>.html`: the resource a view is served as (`resources/list`, `resources/read`). */
export function viewUri(view: ToolView): string {
  return `ui://crossly/${view}.html`;
}

/** The `_meta` of a listed tool that has a view. About 90 bytes: the default tool list has a size limit. */
export function toolViewMeta(view: ToolView): Record<string, unknown> {
  const resourceUri = viewUri(view);
  return { ui: { resourceUri }, [LEGACY_RESOURCE_URI_META_KEY]: resourceUri };
}
