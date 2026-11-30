import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const importsTools: ToolDef[] = [
  {
    name: 'list_imports',
    operation: 'listImports',
    description:
      "List the seller's import jobs (one per 'pull all my Poshmark listings' run, etc.). Use this to check " +
      'progress of an in-flight import, or to audit what has been imported in the past.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/imports'),
  },
  {
    name: 'get_import',
    operation: 'getImport',
    description:
      'Get the status + counts of a single import job. Status values: queued | running | completed | ' +
      'failed | cancelled. `importedCount` / `skippedCount` / `errorCount` track per-listing outcomes.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Import job UUID.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/imports/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'start_import',
    operation: 'createImport',
    description:
      "Kick off an import of the seller's existing listings from a connected platform. Creates inventory " +
      'items + listing records for every existing listing on that platform, deduping by SKU or platform listing ' +
      'ID. Best for onboarding flows ("import everything I have on Poshmark"). Returns immediately with a job ' +
      'id; poll with get_import or list_imports.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          description:
            'Platform ID — one of poshmark, mercari, depop, grailed, vinted, whatnot, vestiaire, offerup, curtsy, facebook, ebay, etsy, shopify, amazon, walmart.',
        },
        marketplaces: {
          type: 'array',
          items: { type: 'string' },
          description:
            'eBay only: the sites to import, e.g. ["EBAY_GB"]. One eBay account can list each item on several ' +
            'sites (ebay.co.uk, ebay.com, ebay.com.au…), each copy its own listing. Call list_import_sites first; ' +
            'when it returns more than one site, ask the seller which to import. Omit for every site.',
        },
        listOnCrossly: {
          type: 'boolean',
          description:
            'Also list everything the import brings in on the Crossly marketplace, once each item’s details ' +
            'have finished coming over. Recommended: an imported listing already has what a listing needs.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        '/v1/imports',
        {
          platform: args.platform,
          ...(Array.isArray(args.marketplaces) && args.marketplaces.length ? { marketplaces: args.marketplaces } : {}),
          ...(args.listOnCrossly === true ? { listOnCrossly: true } : {}),
        },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'list_import_sites',
    operation: 'getImportSite',
    description:
      "Which sites a connected account's listings are on, with counts (eBay: ebay.co.uk, ebay.com, ebay.com.au… — " +
      'one item per site, each its own listing). Use before start_import: if more than one site comes back, ask ' +
      "the seller which to import (often only their home site is the master; the others are copies).",
    inputSchema: {
      type: 'object',
      properties: { platform: { type: 'string', description: 'Platform ID. Default ebay.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/imports/sites', { platform: (args.platform as string | undefined) ?? 'ebay' }),
  },
  {
    // No `operation` until the generated operation table (ci:pull-generated) carries POST /v1/imports/competitor.
    name: 'import_competitor_csv',
    description:
      'Switch a seller from another crosslister: import the CSV they exported from Vendoo, List Perfectly, ' +
      'Crosslist, Nifty or PrimeLister into their Crossly inventory. ALWAYS call with dryRun=true first and show ' +
      'the seller the counts: every row comes back as will_create (a new item + a DRAFT listing), will_merge ' +
      '(its SKU is already on file; filled cells update that item, blank cells leave it alone), already_in (a ' +
      'marketplace link in the row is already one of their listings, so it is skipped), over_limit (past the ' +
      "plan's monthly item limit) or problem (with a message and the spreadsheet line). Marketplace URL columns " +
      '(eBay URL, Poshmark link, ...) become "already listed there" records that the marketplace sync tracks: ' +
      'nothing is relisted or published. A new row needs a title and a price. Omit tool to read it from the ' +
      'header; a 400 tool_unknown means ask the seller which tool the file came from.',
    inputSchema: {
      type: 'object',
      properties: {
        csv: { type: 'string', description: "The export file's text, header row included." },
        tool: {
          type: 'string',
          enum: ['vendoo', 'list_perfectly', 'crosslist', 'nifty', 'primelister'],
          description: 'The tool the file came from. Omit to detect it from the header.',
        },
        dryRun: { type: 'boolean', description: 'Report what would happen without writing anything. Do this first.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['csv'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { csv, tool, dryRun, idempotencyKey } = args as {
        csv: string;
        tool?: string;
        dryRun?: boolean;
        idempotencyKey?: string;
      };
      return apiPost('/v1/imports/competitor', { csv, ...(tool ? { tool } : {}), ...(dryRun !== undefined ? { dryRun } : {}) }, idempotencyKey);
    },
  },
];
