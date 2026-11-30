import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Toolbox — the creator asset store (docs/creator/04 §3, 05 §3.7):
 * models, scripts, sounds, images and packages other creators publish from
 * Carnival Studio, ready to insert into your places.
 *
 * Money and licence rules the agent must respect and explain:
 *   - free sharing is the default; a paid asset earns its author 80% of net
 *     (Crossly keeps 20%, out of which it pays card processing);
 *   - buying is a LICENCE to use the asset in experiences YOU own — not to
 *     resell it or put it inside another Toolbox asset (assets that include
 *     free assets credit them automatically);
 *   - a person always pays on Crossly: buy_toolbox_asset only opens a
 *     checkout and returns checkoutUrl;
 *   - refunds: within 14 days, and only while no published version of yours
 *     uses the asset;
 *   - every version is moderated (automated scans, then the review desk).
 */
const ASSET = { type: 'string', format: 'uuid', description: 'The Toolbox asset (from search_toolbox).' } as const;
const KIND = {
  type: 'string',
  enum: ['model', 'script', 'sound', 'image', 'package', 'animation'],
  description: 'model: parts and models (no scripts); script: Script/LocalScript/ModuleScript (and Folders) only; sound: a Sound; image: a Decal, Texture or image GUI object; package: anything, including models with scripts; animation: Animation instances (keyframed crossly-anim/1 clips from the Studio Animation Editor, or builtin:/emote: ids) and Folders.',
} as const;
const NODES = {
  type: 'object',
  description: '{ nodes: [crossly-place/1 nodes] } — each { class, name?, props?, attributes?, tags?, children? }. At most 5000 objects and 4 MB; sounds and images reference files you uploaded for your games in Carnival Studio (the editor Import).',
  properties: { nodes: { type: 'array', description: 'Top-level objects of the asset (at most 100; group more into a Model).' } },
  required: ['nodes'],
} as const;
const PRICE = { type: 'integer', minimum: 0, maximum: 50000, description: 'Price in whole US cents: 0 = free (the default), paid 50-50000 cents. Paid assets need a Pro plan and a verified identity; new authors are capped at 2000 cents until they have 5 sales.' } as const;

export const toolboxTools: ToolDef[] = [
  {
    name: 'search_toolbox',
    operation: 'listToolboxAssets',
    description: 'Search approved Toolbox assets by text, kind and price. Each result says whether you may insert it now (owned: free, yours, or licensed).',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 80, description: 'Words in the name, description or tags.' },
        kind: KIND,
        price: { type: 'string', enum: ['free', 'paid', 'all'], description: 'A price filter, not an amount: free = 0 cents only; paid = priced assets only; all = both (default).' },
        sort: { type: 'string', enum: ['popular', 'new', 'price', 'top_rated'], description: 'popular: most installs first (default); new: most recently updated; price: cheapest first; top_rated: highest average stars first.' },
        minRating: { type: 'number', minimum: 1, maximum: 5, description: 'Only assets averaging at least this many stars.' },
        cursor: { type: 'string', maxLength: 200, description: 'pagination.nextCursor from the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 60, description: 'Results per page (1-60).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/toolbox/assets', args as Record<string, unknown>),
  },
  {
    name: 'toolbox_list_ratings',
    operation: 'getToolboxAssetRating',
    description: "An asset's ratings: average stars, the 1-5 breakdown, recent reviews, your own, and whether you may rate it (you bought or installed it and it is not yours).",
    inputSchema: { type: 'object', properties: { assetId: ASSET }, required: ['assetId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/toolbox/assets/${(args as { assetId: string }).assetId}/ratings`, {}),
  },
  {
    name: 'toolbox_rate_asset',
    operation: 'updateToolboxAssetRatingMine',
    description: 'Rate a Toolbox asset you bought or installed: 1-5 stars and an optional review (1000 characters, moderated). Rating again replaces your rating; use toolbox_unrate_asset to remove it.',
    inputSchema: {
      type: 'object',
      properties: { assetId: ASSET, stars: { type: 'integer', minimum: 1, maximum: 5, description: 'Your rating, 1 (worst) to 5 (best) stars.' }, body: { type: 'string', maxLength: 1000, description: 'Optional written review, up to 1000 characters; moderated before it shows.' } },
      required: ['assetId', 'stars'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { assetId, ...body } = args as { assetId: string; stars: number; body?: string };
      return apiPut(`/v1/toolbox/assets/${assetId}/ratings/mine`, body);
    },
  },
  {
    name: 'toolbox_unrate_asset',
    operation: 'deleteToolboxAssetRatingMine',
    description: 'Remove your rating of a Toolbox asset.',
    inputSchema: { type: 'object', properties: { assetId: ASSET }, required: ['assetId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/toolbox/assets/${(args as { assetId: string }).assetId}/ratings/mine`),
  },
  {
    name: 'show_toolbox_asset',
    operation: 'getToolboxAsset',
    description: 'One Toolbox asset: author, price, versions, credits (assets it includes), the licence text, what it contains (object classes, scripts or not) and your purchase if any.',
    inputSchema: { type: 'object', properties: { assetId: ASSET }, required: ['assetId'], additionalProperties: false },
    handler: (args) => {
      const { assetId } = args as { assetId: string };
      return apiGet(`/v1/toolbox/assets/${assetId}`, {});
    },
  },
  {
    name: 'use_toolbox_asset',
    operation: 'createToolboxAssetUse',
    description:
      'Get an asset\'s objects for a place you can edit (free, your own, or licensed to the experience\'s owner); they come stamped with the asset id for credit. ' +
      'With insert: true they are inserted into the place for everyone editing it (under parentId, default Workspace).',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: ASSET,
        experienceId: { type: 'string', format: 'uuid', description: 'The experience you are building.' },
        placeId: { type: 'string', format: 'uuid', description: 'The place to use it in.' },
        parentId: { type: 'string', maxLength: 80, description: 'Node id to insert under (from get_worlds_collab_session); default the Workspace.' },
        insert: { type: 'boolean', description: 'Insert into the place now (true) or just return the objects (false, default).' },
      },
      required: ['assetId', 'experienceId', 'placeId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { assetId, ...body } = args as { assetId: string; experienceId: string; placeId: string; parentId?: string; insert?: boolean };
      return apiPost(`/v1/toolbox/assets/${assetId}/use`, body);
    },
  },
  {
    name: 'buy_toolbox_asset',
    operation: 'createToolboxAssetPurchase',
    description: 'Open a Crossly checkout for a paid asset: returns the price, tax, total (cents) and checkoutUrl, where the user pays in person. Nothing is charged by this call. The licence covers experiences the buyer owns only.',
    inputSchema: { type: 'object', properties: { assetId: ASSET }, required: ['assetId'], additionalProperties: false },
    handler: (args) => {
      const { assetId } = args as { assetId: string };
      return apiPost(`/v1/toolbox/assets/${assetId}/purchase`, {});
    },
  },
  {
    name: 'get_toolbox_purchase',
    operation: 'getToolboxPurchase',
    description: 'A Toolbox purchase: status (open, paying, paid, refunded…), amounts in cents and the checkoutUrl.',
    inputSchema: { type: 'object', properties: { purchaseId: { type: 'string', format: 'uuid', description: 'The purchase (from buy_toolbox_asset).' } }, required: ['purchaseId'], additionalProperties: false },
    handler: (args) => {
      const { purchaseId } = args as { purchaseId: string };
      return apiGet(`/v1/toolbox/purchases/${purchaseId}`, {});
    },
  },
  {
    name: 'refund_toolbox_purchase',
    operation: 'createToolboxPurchaseRefund',
    description: 'Refund a Toolbox purchase in full: allowed within 14 days of paying and only while no published version of your experiences uses the asset. The licence ends. Confirm with the user first.',
    inputSchema: {
      type: 'object',
      properties: {
        purchaseId: { type: 'string', format: 'uuid', description: 'The purchase to refund.' },
        reason: { type: 'string', maxLength: 500, description: 'Why (shared with the author, at most 500 characters).' },
      },
      required: ['purchaseId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { purchaseId, reason } = args as { purchaseId: string; reason?: string };
      return apiPost(`/v1/toolbox/purchases/${purchaseId}/refund`, reason ? { reason } : {});
    },
  },
  {
    name: 'get_toolbox_library',
    operation: 'listToolboxLibrary',
    description: 'Everything you may insert: free assets you have used, licences you bought, and your own assets.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/toolbox/library', {}),
  },
  {
    name: 'list_my_toolbox_assets',
    operation: 'listToolboxMine',
    description: 'Assets you authored: status, the latest version\'s review state and note, installs and your earnings in cents.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/toolbox/mine', {}),
  },
  {
    name: 'publish_toolbox_asset',
    operation: 'createToolboxAsset',
    description:
      'Publish a new Toolbox asset from place objects. Its first version is scanned (structure, script lint, text, uploaded files, dependencies) and reviewed before it is listed. ' +
      'Paid assets other authors made cannot be included (a licence is not redistribution); free ones are credited.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: KIND,
        name: { type: 'string', maxLength: 80, description: 'Asset name (at most 80 characters).' },
        description: { type: 'string', maxLength: 2000, description: 'What it is and how to use it (at most 2000 characters).' },
        tags: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 24 }, description: 'Up to 8 search tags.' },
        priceCents: PRICE,
        payload: NODES,
        notes: { type: 'string', maxLength: 2000, description: 'Version notes (shown on the asset page).' },
        thumbnailUrl: { type: 'string', maxLength: 2000, description: 'https URL of a thumbnail image.' },
      },
      required: ['kind', 'name', 'payload'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/toolbox/assets', args),
  },
  {
    name: 'update_toolbox_asset',
    operation: 'updateToolboxAsset',
    description: 'Change an asset\'s name, description, tags, price or thumbnail. Text changes are scanned again; a price change applies to new purchases only.',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: ASSET,
        name: { type: 'string', maxLength: 80, description: 'New name.' },
        description: { type: 'string', maxLength: 2000, description: 'New description.' },
        tags: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 24 }, description: 'Replaces the tags (up to 8).' },
        priceCents: PRICE,
        thumbnailUrl: { type: 'string', maxLength: 2000, description: 'https URL of a thumbnail image.' },
      },
      required: ['assetId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { assetId, ...patch } = args as { assetId: string } & Record<string, unknown>;
      return apiPatch(`/v1/toolbox/assets/${assetId}`, patch);
    },
  },
  {
    name: 'publish_toolbox_version',
    operation: 'createToolboxAssetVersion',
    description: 'Publish a new version of your asset. It is moderated; the approved version stays live until the new one is approved.',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: ASSET,
        payload: NODES,
        notes: { type: 'string', maxLength: 2000, description: 'What changed in this version.' },
      },
      required: ['assetId', 'payload'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { assetId, ...body } = args as { assetId: string; payload: unknown; notes?: string };
      return apiPost(`/v1/toolbox/assets/${assetId}/versions`, body);
    },
  },
  {
    name: 'retire_toolbox_asset',
    operation: 'createToolboxAssetRetire',
    description: 'Take your asset off the Toolbox. Licences already bought and copies already inserted keep working. Confirm with the user first.',
    inputSchema: { type: 'object', properties: { assetId: ASSET }, required: ['assetId'], additionalProperties: false },
    handler: (args) => {
      const { assetId } = args as { assetId: string };
      return apiPost(`/v1/toolbox/assets/${assetId}/retire`, {});
    },
  },
  {
    name: 'list_toolbox_sales',
    operation: 'listToolboxSales',
    description: 'Sales of your Toolbox assets, newest first: gross, net (after tax and refunds) and your 80% share, all in cents.',
    inputSchema: {
      type: 'object',
      properties: {
        cursor: { type: 'string', maxLength: 200, description: 'pagination.nextCursor from the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Sales per page (1-100).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/toolbox/sales', args as Record<string, unknown>),
  },
];
