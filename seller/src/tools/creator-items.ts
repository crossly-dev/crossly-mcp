import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Creator Studio → Items: wearables from Crossly's garment templates
 * (recolour panels, pass automated budget checks, submit for review) and your
 * own .glb models against the world-kit budgets. Writes need the items:write (or world:create)
 * scope and a paid seller plan; nothing goes on sale before review.
 */
const id = { type: 'string', format: 'uuid', description: 'The wearable or model id.' };
const colourways = {
  type: 'array', minItems: 1, maxItems: 8,
  items: { type: 'object', properties: { name: { type: 'string', maxLength: 32 }, colors: { type: 'object', additionalProperties: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' } } }, required: ['name', 'colors'], additionalProperties: false },
  description: 'Colourways: a name and a #rrggbb colour for every panel the template lists (creator_items_templates).',
};
const priceCosm = { type: 'integer', minimum: 1, maximum: 1000000, description: 'Price in whole COSM (the in-platform currency; never cash). Creators earn the COSM royalty.' };
const maxSupply = { type: ['integer', 'null'], minimum: 1, maximum: 1000000, description: 'Edition size; null or absent for an open edition.' };
const use = { type: 'string', enum: ['prop', 'wearable'], description: 'prop = a scene object; wearable = worn on the humanoid (adds the bone/rig checks).' };
const glbBase64 = { type: 'string', description: 'The .glb file, base64 (at most 4 MB decoded).' };

export const creatorItemsTools: ToolDef[] = [
  {
    name: 'creator_items_templates',
    operation: 'getCreatorItemTemplate',
    description: 'Wearable templates: each garment the Crossly avatar wears, its recolourable panels and default colours, and its measured cost (triangles, draw calls, bones, bytes, phone LOD) against the per-wearable budget.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/items/templates', {}),
  },
  {
    name: 'creator_items_list_wearables',
    operation: 'listCreatorItemWearables',
    description: 'Your wearables: drafts, in review, live or with changes requested, each with its automated checks.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/items/wearables', {}),
  },
  {
    name: 'creator_items_create_wearable',
    operation: 'createCreatorItemWearable',
    description: 'Start a wearable from a template with colourways and a COSM price. Text is filtered; answers the automated checks. Needs a paid seller plan.',
    inputSchema: {
      type: 'object',
      properties: {
        templateKey: { type: 'string', description: 'Template key from creator_items_templates, e.g. hoodie.' },
        slug: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{1,30}$', description: 'Your short id for it, lowercase with hyphens.' },
        name: { type: 'string', maxLength: 80, description: 'Display name.' },
        description: { type: 'string', maxLength: 1000, description: 'Optional description.' },
        colourways, priceCosm, maxSupply,
      },
      required: ['templateKey', 'slug', 'name', 'colourways', 'priceCosm'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/creator/items/wearables', args),
  },
  {
    name: 'creator_items_get_wearable',
    operation: 'getCreatorItemWearable',
    description: 'One of your wearables with its checks, review state and reviewer note.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: wid } = args as { id: string }; return apiGet(`/v1/creator/items/wearables/${wid}`, {}); },
  },
  {
    name: 'creator_items_update_wearable',
    operation: 'updateCreatorItemWearable',
    description: 'Edit a draft wearable (name, description, colourways, price, edition). Submitted wearables are frozen.',
    inputSchema: {
      type: 'object',
      properties: { id, name: { type: 'string', maxLength: 80, description: 'Display name.' }, description: { type: 'string', maxLength: 1000, description: 'Description.' }, colourways, priceCosm, maxSupply },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => { const { id: wid, ...patch } = args as { id: string } & Record<string, unknown>; return apiPatch(`/v1/creator/items/wearables/${wid}`, patch); },
  },
  {
    name: 'creator_items_delete_wearable',
    operation: 'deleteCreatorItemWearable',
    description: 'Delete a draft wearable.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: wid } = args as { id: string }; return apiDelete(`/v1/creator/items/wearables/${wid}`); },
  },
  {
    name: 'creator_items_submit_wearable',
    operation: 'createCreatorItemWearableSubmit',
    description: 'Submit a wearable whose checks pass for review: each colourway becomes a COSM design, inactive until approved. Needs an https preview (creator_items_upload_preview).',
    inputSchema: { type: 'object', properties: { id, previewImageUrl: { type: 'string', format: 'uri', description: 'https URL from creator_items_upload_preview.' } }, required: ['id', 'previewImageUrl'], additionalProperties: false },
    handler: (args) => { const { id: wid, previewImageUrl } = args as { id: string; previewImageUrl: string }; return apiPost(`/v1/creator/items/wearables/${wid}/submit`, { previewImageUrl }); },
  },
  {
    name: 'creator_items_upload_preview',
    operation: 'createCreatorItemPreview',
    description: 'Upload a preview PNG (at most 1 MB, 2048 px): parsed, scanned and stored on the Crossly CDN; answers its https URL.',
    inputSchema: { type: 'object', properties: { pngBase64: { type: 'string', description: 'The PNG, base64.' } }, required: ['pngBase64'], additionalProperties: false },
    handler: (args) => apiPost('/v1/creator/items/previews', args),
  },
  {
    name: 'creator_items_check_model',
    operation: 'createCreatorItemModelCheck',
    description: 'Budget report for a .glb, storing nothing: every limit with pass/fail (triangles, draw calls, texture edge per phone/desktop; size, nodes, meshes, images, animations; bones for wearables), problems and LOD suggestions.',
    inputSchema: { type: 'object', properties: { glbBase64, use }, required: ['glbBase64'], additionalProperties: false },
    handler: (args) => apiPost('/v1/creator/items/models/check', args),
  },
  {
    name: 'creator_items_list_models',
    operation: 'listCreatorItemModels',
    description: 'Your uploaded 3D models with their budget reports and review state.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/items/models', {}),
  },
  {
    name: 'creator_items_upload_model',
    operation: 'createCreatorItemModel',
    description: 'Upload a .glb: validated, measured and stored (quarantined until approved). An over-budget model is refused with every failing number.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', maxLength: 80, description: 'Display name.' }, glbBase64, use }, required: ['name', 'glbBase64'], additionalProperties: false },
    handler: (args) => apiPost('/v1/creator/items/models', args),
  },
  {
    name: 'creator_items_get_model',
    operation: 'getCreatorItemModel',
    description: 'One of your models with its budget report.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: mid } = args as { id: string }; return apiGet(`/v1/creator/items/models/${mid}`, {}); },
  },
  {
    name: 'creator_items_submit_model',
    operation: 'createCreatorItemModelSubmit',
    description: 'Send an uploaded model to art review.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: mid } = args as { id: string }; return apiPost(`/v1/creator/items/models/${mid}/submit`, {}); },
  },
  {
    name: 'creator_items_delete_model',
    operation: 'deleteCreatorItemModel',
    description: 'Delete a draft or rejected model.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: mid } = args as { id: string }; return apiDelete(`/v1/creator/items/models/${mid}`); },
  },
];
