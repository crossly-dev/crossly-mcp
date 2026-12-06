import { apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Creator Studio › Creations and Minting: one list of everything you made, one detail per creation, the Minting
 * rows, buyer-review management and template uploads that create drafts. Reads need creator:read; managing a
 * review or uploading needs items:write. No tool spends, mints or deploys; creator_creations_submit sends a creation to review.
 */
const FORMAT = { type: 'string', enum: ['wearable', 'model', 'decor', 'interactive', 'card', 'classic_game', 'card_game'], description: 'The creation format.' } as const;
const ID = { type: 'string', description: 'The creation id (a card is <setId>.<slug>).' } as const;
const REVIEW_ID = { type: 'string', format: 'uuid', description: 'The buyer review id.' } as const;
const seg = (s: unknown) => encodeURIComponent(String(s));

export const creatorCreationsTools: ToolDef[] = [
  {
    name: 'creator_creations_list',
    operation: 'listCreatorCreations',
    description: 'Every creation of your shop in one list (wearables, 3D objects, decor, interactive objects, each card of your card sets, Classic and card games) with status, collection, rating, earnings and mint status.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['item', 'card', 'decor', 'interactive', 'game'], description: 'Only this kind.' },
        format: FORMAT,
        status: { type: 'string', enum: ['draft', 'in_review', 'changes_requested', 'live', 'paused', 'rejected', 'retired'], description: 'Only this status.' },
        collection: { type: 'string', description: 'Only creations in this collection (set-<uuid>, launch-<uuid>, <chain>-<contract>).' },
        q: { type: 'string', description: 'Name contains.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/creator/creations', { ...(args as Record<string, unknown>) }),
  },
  {
    name: 'creator_creations_get',
    operation: 'getCreatorCreation',
    description: 'One creation: status timeline with every submission and reviewer note, the files it uses, where it sells, its sales, buyer reviews and mint status.',
    inputSchema: { type: 'object', properties: { format: FORMAT, id: ID }, required: ['format', 'id'], additionalProperties: false },
    handler: (args) => {
      const { format, id } = args as { format: string; id: string };
      return apiGet(`/v1/creator/creations/${seg(format)}/${seg(id)}`, {});
    },
  },
  {
    name: 'creator_creations_reviews',
    operation: 'listCreatorCreationReviews',
    description: 'Buyer reviews of one creation, newest first (hidden ones included).',
    inputSchema: { type: 'object', properties: { format: FORMAT, id: ID, cursor: { type: 'string', format: 'date-time', description: 'Paging cursor: the ISO 8601 date-time the previous page returned as its next cursor; omit for the newest reviews.' } }, required: ['format', 'id'], additionalProperties: false },
    handler: (args) => {
      const { format, id, cursor } = args as { format: string; id: string; cursor?: string };
      return apiGet(`/v1/creator/creations/${seg(format)}/${seg(id)}/reviews`, { cursor });
    },
  },
  {
    name: 'creator_creations_review_reply',
    operation: 'createCreatorReviewReply',
    description: 'Reply to a buyer review of your creation, or change your reply.',
    inputSchema: { type: 'object', properties: { reviewId: REVIEW_ID, reply: { type: 'string', maxLength: 1000, description: 'Your public reply shown under the review, up to 1000 characters; replaces any earlier reply.' } }, required: ['reviewId', 'reply'], additionalProperties: false },
    handler: (args) => {
      const { reviewId, reply } = args as { reviewId: string; reply: string };
      return apiPost(`/v1/creator/reviews/${seg(reviewId)}/reply`, { reply });
    },
  },
  {
    name: 'creator_creations_review_hide',
    description: 'Hide a buyer review from your public page, or show it again (hidden: false). It is kept and its rating still counts.',
    inputSchema: { type: 'object', properties: { reviewId: REVIEW_ID, hidden: { type: 'boolean', description: 'true hides the review from your public page; false shows it again.' }, reason: { type: 'string', maxLength: 300, description: 'Optional private note on why it was hidden (up to 300 characters); used only when hiding.' } }, required: ['reviewId', 'hidden'], additionalProperties: false },
    handler: (args) => {
      const { reviewId, hidden, reason } = args as { reviewId: string; hidden: boolean; reason?: string };
      return hidden
        ? apiPost(`/v1/creator/reviews/${seg(reviewId)}/hide`, reason ? { reason } : {})
        : apiPost(`/v1/creator/reviews/${seg(reviewId)}/unhide`, {});
    },
  },
  {
    name: 'creator_creations_review_report',
    operation: 'createCreatorReviewReport',
    description: 'Report a buyer review to Crossly (abuse, spam, not a real buyer).',
    inputSchema: { type: 'object', properties: { reviewId: REVIEW_ID, reason: { type: 'string', minLength: 3, maxLength: 600, description: 'What is wrong with the review (abuse, spam, not a real buyer…), 3-600 characters, for Crossly staff.' } }, required: ['reviewId', 'reason'], additionalProperties: false },
    handler: (args) => {
      const { reviewId, reason } = args as { reviewId: string; reason: string };
      return apiPost(`/v1/creator/reviews/${seg(reviewId)}/report`, { reason });
    },
  },
  {
    name: 'creator_creations_submit',
    operation: 'createCreatorCreationSubmit',
    description: "Send one creation to review through its format's own submit: wearable (uses the preview saved on the draft unless previewImageUrl is given), model, decor, interactive, or a card (its whole set goes). Games are published with world-kit. Needs items:write and the creator plan.",
    inputSchema: {
      type: 'object',
      properties: { format: FORMAT, id: ID, previewImageUrl: { type: 'string', format: 'uri', description: 'Wearables only: an uploaded https preview.' } },
      required: ['format', 'id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { format, id, previewImageUrl } = args as { format: string; id: string; previewImageUrl?: string };
      return apiPost(`/v1/creator/creations/${seg(format)}/${seg(id)}/submit`, previewImageUrl ? { previewImageUrl } : {});
    },
  },
  {
    name: 'creator_creations_status',
    operation: 'getCreatorCreationStatus',
    description: "Where one creation stands: its status (draft, in_review, changes_requested, live, paused, rejected, retired), the reviewer's last note and its status timeline.",
    inputSchema: { type: 'object', properties: { format: FORMAT, id: ID }, required: ['format', 'id'], additionalProperties: false },
    handler: (args) => {
      const { format, id } = args as { format: string; id: string };
      return apiGet(`/v1/creator/creations/${seg(format)}/${seg(id)}/status`, {});
    },
  },
  {
    name: 'creator_minting',
    operation: 'getCreatorMinting',
    description: 'Everything you take on chain as collection rows (card sets, launches, claimed contracts, live items that can start a collection, and game items: tradeable Carnival game products and NFT declarations for your games, source game_item with an href) with a six-stage status: gettingReady and launched.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/minting', {}),
  },
  {
    name: 'creator_collection_get',
    operation: 'getCreatorCollection',
    description: "One collection by id (set-<uuid> for a card set, launch-<uuid> for an undeployed launch, <chain>-<contract> for a deployed or claimed contract): its six-stage road to the chain, the launch phase timeline and proceeds, sales by marketplace, royalty estimate, holders, its cards or creations with their earnings, holder perks set at mint, and which actions apply. Read-only: deploying and withdrawing are signed in the creator's wallet on crossly.net.",
    inputSchema: { type: 'object', properties: { collectionId: { type: 'string', minLength: 5, maxLength: 140, description: 'The collection id: set-<uuid> for a card set, launch-<uuid> for an undeployed launch, or <chain>-<contract> for a deployed or claimed contract.' } }, required: ['collectionId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/creator/collections/${seg((args as { collectionId: string }).collectionId)}`, {}),
  },
  {
    name: 'creator_collection_perks_get',
    operation: 'getCreatorCollectionPerk',
    description: "A collection's holder perks (what holding a token gets you: percent off at your own shop, early access, a World item, a loyalty tier), whether they can be edited, and why not (a card set not started yet, a contract claimed from elsewhere).",
    inputSchema: { type: 'object', properties: { collectionId: { type: 'string', minLength: 5, maxLength: 140, description: 'The collection id: set-<uuid> for a card set, launch-<uuid> for an undeployed launch, or <chain>-<contract> for a deployed or claimed contract.' } }, required: ['collectionId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/creator/collections/${seg((args as { collectionId: string }).collectionId)}/perks`, {}),
  },
  {
    name: 'creator_collection_perks_set',
    operation: 'updateCreatorCollectionPerk',
    description: "Replace a collection's holder perks, at most one of each type: percent_off { percent 1-50 } at your own shop, early_access { hours 1-720 }, world_item { creationRef '<format>:<id>', name }, loyalty_tier { tierId (one of your loyalty tiers), tierName }; each may carry a note. An empty list removes them. Fails with 409 when the collection has no launch yet.",
    inputSchema: {
      type: 'object',
      properties: {
        collectionId: { type: 'string', minLength: 5, maxLength: 140, description: 'The collection id: set-<uuid> for a card set, launch-<uuid> for an undeployed launch, or <chain>-<contract> for a deployed or claimed contract.' },
        perks: {
          type: 'array',
          maxItems: 4,
          description:
            'The full new perk list (replaces the old one; [] removes all), at most one per type: percent_off needs percent (1-50 percent off at your own shop); early_access needs hours (1-720 hours before the public); world_item needs creationRef (<format>:<id>) and name; loyalty_tier needs tierId (one of your loyalty tiers) and tierName. Any perk may add a note.',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['percent_off', 'early_access', 'world_item', 'loyalty_tier'] },
              percent: { type: 'integer', minimum: 1, maximum: 50 },
              hours: { type: 'integer', minimum: 1, maximum: 720 },
              creationRef: { type: 'string' },
              name: { type: 'string', maxLength: 80 },
              tierId: { type: 'string' },
              tierName: { type: 'string', maxLength: 60 },
              note: { type: 'string', maxLength: 200 },
            },
            required: ['type'],
          },
        },
      },
      required: ['collectionId', 'perks'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { collectionId, perks } = args as { collectionId: string; perks: unknown[] };
      return apiPut(`/v1/creator/collections/${seg(collectionId)}/perks`, { perks });
    },
  },
  {
    name: 'creator_template',
    operation: 'getCreatorTemplate',
    description: 'The template files for making creations in bulk: crossly-creation.json, creations.csv where it applies, and a README.',
    inputSchema: { type: 'object', properties: { format: { type: 'string', enum: ['wearable', 'model', 'decor', 'interactive', 'card_set', 'card_game'], description: 'Which template: wearable = avatar clothing, model = a 3D model, decor = placeable decor, interactive = an interactive object, card_set = a trading-card set (with creations.csv), card_game = card games composed from your card sets (deck size, copies, win condition, cover).' } }, required: ['format'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/creator/templates/${seg((args as { format: string }).format)}`, {}),
  },
  {
    name: 'creator_import_validate',
    operation: 'createCreatorImport',
    description: 'Validate a filled-in template: pass the manifest text, any CSV text by path, and every path in the upload. Returns issues with file, line and column, and a preview. Creates nothing.',
    inputSchema: {
      type: 'object',
      properties: {
        manifest: { type: 'string', description: 'crossly-creation.json as text.' },
        texts: { type: 'object', additionalProperties: { type: 'string' }, description: 'Other text files by path, e.g. creations.csv.' },
        paths: { type: 'array', items: { type: 'string' }, description: 'Every file path in the upload.' },
      },
      required: ['manifest'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/creator/imports', args),
  },
  {
    name: 'creator_import_get',
    operation: 'getCreatorImport',
    description: 'A stored template validation.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', format: 'uuid', description: 'The template validation id creator_import_validate returned.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/creator/imports/${seg((args as { id: string }).id)}`, {}),
  },
  {
    name: 'creator_import_commit',
    operation: 'createCreatorImportCommit',
    description: 'Create the drafts of a validated template upload. Drafts only: nothing is submitted to review; models, decor and interactive objects are listed to finish in their editor.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', format: 'uuid', description: 'The template validation id creator_import_validate returned.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/creator/imports/${seg((args as { id: string }).id)}/commit`, {}),
  },
];
