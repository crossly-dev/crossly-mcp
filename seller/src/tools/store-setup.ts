/**
 * The store readiness checklist over /v1 (the block on the Settings home and the Dashboard).
 *
 *   get_store_setup_status      GET  /v1/setup/store                    storefronts:read
 *   dismiss_store_setup_step    POST /v1/setup/store/{stepId}/dismiss   storefronts:write
 *
 * Both act on the store `storefrontId` names (X-Storefront-Id), else the default store.
 */
import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import type { ToolDef } from './types.js';

/** STORE_SETUP_STEP_IDS (shared setup/store-steps.ts), the route's enum. */
const STEPS = [
  'marketplace',
  'ship-from',
  'policies',
  'plan',
  'extension',
  'detected-events',
  'desktop',
  'email',
  'teammate',
];

export const storeSetupTools: ToolDef[] = [
  {
    name: 'get_store_setup_status',
    description:
      "The store's setup checklist: each step (marketplace connected, ship-from address, default shipping and " +
      'return policies, plan, browser extension, detected-events rules reviewed, and the optional desktop app, ' +
      'email inbox and teammate) with done, dismissed, optional, a hint and the Crossly page that completes it, ' +
      'plus requiredDone / requiredTotal and `complete` once every required step is done or dismissed. Derived ' +
      'from live state. Use for "is my store set up", "what is left to do before I sell". storefronts:read.',
    inputSchema: {
      type: 'object',
      properties: { ...STOREFRONT_ID_PROP },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/setup/store', args),
  },
  {
    name: 'dismiss_store_setup_step',
    description:
      "Dismiss one step of the store's setup checklist when the seller decided against it (staying on Free, " +
      'keeping the default detection rules, no teammate). A dismissed step counts as handled; dismissing again ' +
      'changes nothing. Answers the checklist. storefronts:write.',
    inputSchema: {
      type: 'object',
      properties: {
        stepId: { type: 'string', enum: STEPS, description: 'The step to dismiss.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['stepId'],
      additionalProperties: false,
    },
    // Only the store travels (as X-Storefront-Id): the step is in the path and the body is empty.
    handler: (args) =>
      storeSend('POST', `/v1/setup/store/${encodeURIComponent(String(args.stepId))}/dismiss`, {
        storefrontId: args.storefrontId,
      }),
  },
];
