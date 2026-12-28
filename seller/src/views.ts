/**
 * The MCP Apps views as resources: what `resources/list` and `resources/read` answer (server.ts).
 *
 * Each view is one self-contained HTML document (script and styles inline, the MCP Apps SDK bundled in, no network
 * request of its own). All four share one built document, `VIEW_DOCUMENT` in generated/view-bundle.ts, and differ
 * only in the `data-view` attribute of its body, so the bundle is held once. Sources: packages/mcp/views/src.
 * Rebuild after changing them: `pnpm --filter @crossly/mcp build:views` (scripts/build-views.mjs), and commit
 * the generated file; `__tests__/views.test.ts` fails when it is stale.
 *
 * The views are static and the same for every caller: nothing here reads an account, so the hosted endpoint answers
 * `resources/list` and `resources/read` of a `ui://` view without a sign-in, as it does `tools/list`.
 *
 * What the resource metadata declares (spec 2026-01-26, `McpUiResourceMeta`):
 *   - `csp`: no connect origins at all (a view never fetches; fresh data comes through the host, by calling the same
 *     read tool again), and only Crossly's own origins for images (listing photos). A photo hosted anywhere else
 *     does not load and the card shows a placeholder.
 *   - `prefersBorder: true`: the host draws the frame and background.
 *   - no `ui.domain`: its format is host-specific (Claude validates a hash of the connector URL and shows an error on
 *     any other value), and a view that makes no request needs no stable origin. ChatGPT reads its own alias,
 *     `openai/widgetDomain`, which its docs still require for a submitted app with UI; no other host reads that key.
 */
import {
  VIEW_DOCUMENT,
  VIEW_NAME_PLACEHOLDER,
  VIEW_RESOURCE_MIME_TYPE,
  VIEW_RESOURCE_URI_META_KEY,
} from './generated/view-bundle.js';
import { LEGACY_RESOURCE_URI_META_KEY, type ToolView, VIEW_NAMES, viewUri } from './view-meta.js';

export { VIEW_RESOURCE_MIME_TYPE, VIEW_RESOURCE_URI_META_KEY, LEGACY_RESOURCE_URI_META_KEY };

/** Origins a view may load images from: Crossly's CDN and site. Nothing else, and no connect origin at all. */
export const VIEW_IMAGE_ORIGINS: readonly string[] = ['https://cdn.crossly.net', 'https://crossly.net'];

const VIEW_INFO: Record<ToolView, { title: string; description: string }> = {
  orders: {
    title: 'Crossly orders',
    description: 'Orders as a ship queue: what still needs shipping first, with marketplace, buyer, date and status.',
  },
  listings: {
    title: 'Crossly listings',
    description: 'Listings as cards: photo, title, price and status; one listing also shows its marketplaces.',
  },
  sales: {
    title: 'Crossly sales summary',
    description: 'Sales, revenue, fees and profit as tiles, or sales over time as a chart.',
  },
  today: {
    title: 'Crossly today',
    description: "Today's to-do counts, the activity streak and the last 14 days of activity.",
  },
};

/** A view's `_meta`: the same on its `resources/list` entry and on its `resources/read` content item. */
export function viewResourceMeta(): Record<string, unknown> {
  return {
    ui: {
      csp: { connectDomains: [], resourceDomains: [...VIEW_IMAGE_ORIGINS] },
      prefersBorder: true,
    },
    'openai/widgetDomain': 'https://crossly.net',
  };
}

export interface ListedViewResource {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
  _meta: Record<string, unknown>;
}

/** Every view, as `resources/list` serves it. */
export function listedViewResources(): ListedViewResource[] {
  return VIEW_NAMES.map((view) => ({
    uri: viewUri(view),
    name: `crossly_${view}_view`,
    title: VIEW_INFO[view].title,
    description: VIEW_INFO[view].description,
    mimeType: VIEW_RESOURCE_MIME_TYPE,
    _meta: viewResourceMeta(),
  }));
}

const BY_URI = new Map<string, ToolView>(VIEW_NAMES.map((view) => [viewUri(view), view]));
const html = new Map<ToolView, string>();

/** The HTML of one view: the shared document with its body told which view to draw. */
export function viewHtml(view: ToolView): string {
  let doc = html.get(view);
  if (doc === undefined) {
    // A function replacement: the document holds minified script, where `$&` and friends would be read as patterns.
    doc = VIEW_DOCUMENT.replace(VIEW_NAME_PLACEHOLDER, () => view);
    html.set(view, doc);
  }
  return doc;
}

export interface ViewResourceContent {
  uri: string;
  mimeType: string;
  text: string;
  _meta: Record<string, unknown>;
}

/** The content `resources/read` returns for a view's URI, or null when the URI is not one of the views. */
export function readViewResource(uri: string): ViewResourceContent | null {
  const view = BY_URI.get(uri);
  if (!view) return null;
  return { uri, mimeType: VIEW_RESOURCE_MIME_TYPE, text: viewHtml(view), _meta: viewResourceMeta() };
}
