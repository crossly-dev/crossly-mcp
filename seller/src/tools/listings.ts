/**
 * Listings tools — re-export shim.
 *
 * Split into `listings/` when describing every bulk argument pushed the
 * single file past the 650-line cap. `listingsTools` is unchanged: same
 * name, same order, same path templates (v1-parity.test.ts scans the tool
 * files as text, and it walks this directory recursively).
 *
 *   core.ts       one listing at a time — CRUD, crosspost, delist,
 *                 import-by-url, magic-fill, drift discrepancies
 *   bulk.ts       /v1/listings/bulk-* fan-out + the hydrated by-ids fetch
 *   discovery.ts  facets, id materialization, SKU + duplicate checks
 *   tags.ts       listing tags: vocabulary, bulk tag, rename/merge, delete, suggest
 *   duplicate.ts  duplicate / list similar: one listing or a selection into drafts
 *   csv.ts        listings CSV: column catalogue, export with chosen columns, import by Id, saved presets
 *   automation.ts one-click bulk automations: offers to likers/watchers, share, relist, price drop
 *   search.ts     Ask search: a request in words -> listings filters (parse_listings_query)
 *   readiness.ts  publish readiness: what each marketplace still needs before a publish
 *   marketplace-fit.ts  which marketplace suits an item, ranked from the seller's own results
 *   publish-tasks.ts  the Publishing queue: list publish tasks, retry or discard the failed ones
 *   ai-image.ts   BYOK AI listing photos (generate / preview prompt / image provider)
 *   _shared.ts    argument blocks reused across the bulk tools
 */
import { listingsCore } from './listings/core.js';
import { listingsBulk } from './listings/bulk.js';
import { listingsDiscovery } from './listings/discovery.js';
import { listingsAiImage } from './listings/ai-image.js';
import { listingsPhotos } from './listings/photos.js';
import { listingsTags } from './listings/tags.js';
import { listingsDuplicate } from './listings/duplicate.js';
import { listingsAutomation } from './listings/automation.js';
import { listingsCsv } from './listings/csv.js';
import { listingsSearch } from './listings/search.js';
import { listingsReadiness } from './listings/readiness.js';
import { listingsMarketplaceFit } from './listings/marketplace-fit.js';
import { listingsPublishTasks } from './listings/publish-tasks.js';
import { ToolDef } from './types.js';

export const listingsTools: ToolDef[] = [
  ...listingsCore,
  ...listingsBulk,
  ...listingsDiscovery,
  ...listingsAiImage,
  ...listingsTags,
  ...listingsPhotos,
  ...listingsDuplicate,
  ...listingsAutomation,
  ...listingsCsv,
  ...listingsSearch,
  ...listingsReadiness,
  ...listingsMarketplaceFit,
  ...listingsPublishTasks,
];
