import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival imported meshes (docs/creator/04 §4 "Mesh import"): what
 * Studio's Import Mesh dialog does. A .glb is safety-parsed and measured
 * against the phone/desktop budgets, stored on the Crossly CDN (only your
 * team sees it until a reviewed publish uses it), given a phone LOD over 5k
 * triangles and a convex collision hull, and returned as a MeshPart node —
 * or inserted straight into a place's live co-editing session.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const GLB = { type: 'string', description: 'The .glb file, base64 (at most 4 MB before encoding).' } as const;

export const worldsAssetsTools: ToolDef[] = [
  {
    name: 'list_worlds_assets',
    operation: 'listWorldExperienceAssets',
    description: 'Meshes imported into an experience, newest first: MeshId and phone LOD paths, bounds, triangles, hull size, budget report, moderation (pending until a reviewed publish uses them) and a URL loadable now.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many (default 100).' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, limit } = args as { experienceId: string; limit?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/assets`, limit ? { limit } : {});
    },
  },
  {
    name: 'check_worlds_mesh',
    operation: 'createWorldExperienceAssetMeshCheck',
    description: 'Check a .glb for import without storing it: per-device budget lines (triangles, draw calls, texture size, file size), plain-English errors with a fix list, whether a phone LOD will be made, its bounds and hull points.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, glbBase64: GLB }, required: ['experienceId', 'glbBase64'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, glbBase64 } = args as { experienceId: string; glbBase64: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/assets/meshes/check`, { glbBase64 });
    },
  },
  {
    name: 'import_worlds_mesh',
    operation: 'createWorldExperienceAssetMesh',
    description: 'Import a .glb as a MeshPart (true scale, anchored). collision Hull (default) = convex hull of the mesh, Box = its Size box. With placeId it is inserted into that place through its co-editing session (open Studios see it; the activity log names you via MCP); otherwise insert the returned node yourself.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        glbBase64: GLB,
        name: { type: 'string', maxLength: 80, description: 'Name for the MeshPart (default: the file name).' },
        fileName: { type: 'string', description: 'The original file name, used for the default name.' },
        collision: { type: 'string', enum: ['Hull', 'Box'], description: 'Collision proxy: Hull (convex hull, default) or Box.' },
        placeId: { type: 'string', format: 'uuid', description: 'Insert into this place now.' },
        parentId: { type: 'string', description: 'Parent node id in that place (default Workspace, "svc:Workspace").' },
        position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Where it rests, in studs [x, y, z].' },
      },
      required: ['experienceId', 'glbBase64'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/assets/meshes`, body);
    },
  },
];
