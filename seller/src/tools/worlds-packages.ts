import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival Packages (docs/creator/04 §4): a creator's versioned,
 * reusable models and modules. A package is one root node (Model, Folder of
 * ModuleScripts, or one ModuleScript) published in numbered, immutable
 * versions and inserted as COPIES into any place of any experience you can
 * edit. Each copy's root carries its link (CrosslyPackage* attributes) and an
 * auto-update toggle: publishing a version updates every auto-updating copy
 * that was not edited in its place, through the place's co-editing session.
 * Scripts import a package's modules as `package:<Name>` (the root module, or
 * a module named init/index/Main) or `package:<Name>/<Path/To/Module>`.
 */
const PKG = { type: 'string', format: 'uuid', description: 'The package id (list_worlds_packages).' } as const;
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const PLACE = { type: 'string', format: 'uuid', description: 'The place.' } as const;
const NODE = { type: 'string', maxLength: 80, description: 'Node id in the place\'s co-editing session (get_worlds_collab_session doc.nodes, or list_worlds_package_copies).' } as const;
const NODE_JSON = {
  type: 'object',
  description: 'One root node in place JSON: {class, name?, props?, attributes?, tags?, children?}. A Model, Folder or ModuleScript (scripts go inside it).',
} as const;
const FROM = {
  type: 'object',
  description: 'A node in a place you can edit, instead of node JSON: {experienceId, placeId, nodeId}. On create it becomes copy v1 (auto-updating); on publish that copy becomes the new version.',
  properties: { experienceId: EXP, placeId: PLACE, nodeId: NODE },
  required: ['experienceId', 'placeId', 'nodeId'],
  additionalProperties: false,
} as const;

export const worldsPackagesTools: ToolDef[] = [
  {
    name: 'list_worlds_packages',
    operation: 'listWorldPackages',
    description: 'Your package library (newest first) with the newest version number and how many places hold copies. archived: true includes archived packages.',
    inputSchema: { type: 'object', properties: { archived: { type: 'boolean', description: 'Include archived packages.' } }, additionalProperties: false },
    handler: (args) => {
      const { archived } = args as { archived?: boolean };
      return apiGet(`/v1/worlds/packages`, archived ? { archived: 'true' } : {});
    },
  },
  {
    name: 'create_worlds_package',
    operation: 'createWorldPackage',
    description: 'Create a package (version 1) from node JSON or from a node in a place (which then becomes copy v1, auto-updating). The name is how scripts import it: package:<Name>. Starter plan or higher.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_]{0,63}$', description: 'Letters, digits and _; starts with a letter.' },
        description: { type: 'string', maxLength: 2000, description: 'What the package is for (shown in the library and the Toolbox).' },
        notes: { type: 'string', maxLength: 2000, description: 'Version notes.' },
        node: NODE_JSON,
        from: FROM,
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { name, description, notes, node, from } = args as { name: string; description?: string; notes?: string; node?: unknown; from?: unknown };
      return apiPost(`/v1/worlds/packages`, { name, description, notes, node, from });
    },
  },
  {
    name: 'show_worlds_package',
    operation: 'getWorldPackage',
    description: 'A package with its versions (number, notes, size, whether it carries scripts).',
    inputSchema: { type: 'object', properties: { packageId: PKG }, required: ['packageId'], additionalProperties: false },
    handler: (args) => {
      const { packageId } = args as { packageId: string };
      return apiGet(`/v1/worlds/packages/${packageId}`, {});
    },
  },
  {
    name: 'update_worlds_package',
    operation: 'updateWorldPackage',
    description: 'Rename a package or change its description. Copies keep importing by the name they were stamped with until they update.',
    inputSchema: { type: 'object', properties: { packageId: PKG, name: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_]{0,63}$', description: 'New name: letters, digits and _; starts with a letter (scripts import package:<Name>).' }, description: { type: 'string', maxLength: 2000, description: 'What the package is for (shown in the library and the Toolbox).' } }, required: ['packageId'], additionalProperties: false },
    handler: (args) => {
      const { packageId, name, description } = args as { packageId: string; name?: string; description?: string };
      return apiPatch(`/v1/worlds/packages/${packageId}`, { name, description });
    },
  },
  {
    name: 'archive_worlds_package',
    operation: 'deleteWorldPackage',
    description: 'Archive a package: hidden from your library; copies in places keep working but receive no more updates.',
    inputSchema: { type: 'object', properties: { packageId: PKG }, required: ['packageId'], additionalProperties: false },
    handler: (args) => {
      const { packageId } = args as { packageId: string };
      return apiDelete(`/v1/worlds/packages/${packageId}`);
    },
  },
  {
    name: 'publish_worlds_package_version',
    operation: 'createWorldPackageVersion',
    description: 'Publish a new version from node JSON or from a copy in a place. Every auto-updating copy that was not edited in its place is updated live; the result lists per place how many copies updated, were skipped as modified, or are pinned (auto-update off).',
    inputSchema: { type: 'object', properties: { packageId: PKG, notes: { type: 'string', maxLength: 2000, description: 'Version notes.' }, node: NODE_JSON, from: FROM }, required: ['packageId'], additionalProperties: false },
    handler: (args) => {
      const { packageId, notes, node, from } = args as { packageId: string; notes?: string; node?: unknown; from?: unknown };
      return apiPost(`/v1/worlds/packages/${packageId}/versions`, { notes, node, from });
    },
  },
  {
    name: 'show_worlds_package_version',
    operation: 'getWorldPackageVersion',
    description: 'One version of a package with its payload (the root node in place JSON).',
    inputSchema: { type: 'object', properties: { packageId: PKG, number: { type: 'integer', minimum: 1, description: 'Version number.' } }, required: ['packageId', 'number'], additionalProperties: false },
    handler: (args) => {
      const { packageId, number } = args as { packageId: string; number: number };
      return apiGet(`/v1/worlds/packages/${packageId}/versions/${number}`, {});
    },
  },
  {
    name: 'list_worlds_package_in_toolbox',
    operation: 'createWorldPackageToolbox',
    description: 'List the newest version of a package in the Toolbox as an asset of kind package (free, or priced if your plan allows paid assets; the Toolbox review applies).',
    inputSchema: { type: 'object', properties: { packageId: PKG, priceCents: { type: 'integer', minimum: 0, description: 'Price in USD cents: 0 = free, else 50–50000 (paid needs a plan that allows paid Toolbox assets).' }, tags: { type: 'array', items: { type: 'string', maxLength: 24 }, maxItems: 10, description: 'Toolbox search tags (up to 10).' }, notes: { type: 'string', maxLength: 2000, description: 'Version notes.' } }, required: ['packageId'], additionalProperties: false },
    handler: (args) => {
      const { packageId, priceCents, tags, notes } = args as { packageId: string; priceCents?: number; tags?: string[]; notes?: string };
      return apiPost(`/v1/worlds/packages/${packageId}/toolbox`, { priceCents, tags, notes });
    },
  },
  {
    name: 'list_worlds_package_copies',
    operation: 'listWorldExperiencePlacePackages',
    description: 'Package copies in a place: node id, path, version, newest version, whether it was modified in the place, and auto-update.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE }, required: ['experienceId', 'placeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId } = args as { experienceId: string; placeId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/places/${placeId}/packages`, {});
    },
  },
  {
    name: 'insert_worlds_package',
    operation: 'createWorldExperiencePlacePackage',
    description: 'Insert a copy of a package into a place (default: the newest version, auto-update on; modules go to ReplicatedStorage and everything else to Workspace unless parentId is given). Appears live in open Studios.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, placeId: PLACE, packageId: PKG, version: { type: 'integer', minimum: 1, description: 'Version number (default: the newest).' }, parentId: NODE, autoUpdate: { type: 'boolean', description: 'true = the copy follows new versions; false = pinned to its version.' } },
      required: ['experienceId', 'placeId', 'packageId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, placeId, packageId, version, parentId, autoUpdate } = args as { experienceId: string; placeId: string; packageId: string; version?: number; parentId?: string; autoUpdate?: boolean };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/packages`, { packageId, version, parentId, autoUpdate });
    },
  },
  {
    name: 'update_worlds_package_copy',
    operation: 'createWorldExperiencePlacePackageUpdate',
    description: 'Update one copy to a version (default newest), keeping its name, parent and position. A copy edited in the place is refused unless force is true (its edits are then replaced).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, nodeId: NODE, version: { type: 'integer', minimum: 1, description: 'Version number (default: the newest).' }, force: { type: 'boolean', description: 'Replace the copy even if it was edited in the place (its edits are lost).' } }, required: ['experienceId', 'placeId', 'nodeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, nodeId, version, force } = args as { experienceId: string; placeId: string; nodeId: string; version?: number; force?: boolean };
      return apiPost(`/v1/worlds/experiences/${experienceId}/places/${placeId}/packages/${nodeId}/update`, { version, force });
    },
  },
  {
    name: 'set_worlds_package_auto_update',
    operation: 'updateWorldExperiencePlacePackage',
    description: 'Turn auto-update on or off for one copy. Off pins the copy to its version; it then shows "update available".',
    inputSchema: { type: 'object', properties: { experienceId: EXP, placeId: PLACE, nodeId: NODE, autoUpdate: { type: 'boolean', description: 'true = the copy follows new versions; false = pinned to its version.' } }, required: ['experienceId', 'placeId', 'nodeId', 'autoUpdate'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, placeId, nodeId, autoUpdate } = args as { experienceId: string; placeId: string; nodeId: string; autoUpdate: boolean };
      return apiPatch(`/v1/worlds/experiences/${experienceId}/places/${placeId}/packages/${nodeId}`, { autoUpdate });
    },
  },
];
