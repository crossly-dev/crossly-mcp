import type { ToolDef } from '../types.js';
import { workflowCatalog } from './catalog.js';
import { workflowRuns } from './runs.js';
import { workflowVersions } from './versions.js';
import { workflowWaiting } from './waiting.js';
import { workflowCrud } from './workflows.js';

/**
 * Workflows — Crossly's one automation engine (docs/WORKFLOWS.md §11), over /v1/workflows*, /v1/workflow-runs*
 * and /v1/workflow-approvals*, plus the unified Waiting-for-you queue (approvals_list / approvals_decide over
 * /v1/approvals*). Rules and chains are workflows now; the *_automation_rule and *_workflow_chain tools
 * still work through the deprecated facades, but new automations should be built here.
 *
 * How an agent builds one:
 *   1. get_workflow_catalog (summary=true, then types=[…]) or list_workflow_templates, or
 *      workflow_draft_from_prompt (the seller's words → a validated draft graph, staged: nothing saved)
 *   2. create_workflow with a graph (or use_workflow_template)
 *   3. validate_workflow / test_workflow mode "dry" → read get_workflow_run
 *   4. activate_workflow — after the seller agrees
 *
 * ── UNITS ─────────────────────────────────────────────────────────────
 * Money params and item fields are integer CENTS (`priceCents`, `floorCents`); percents are 0-100; durations are
 * { amount, unit } objects. The catalog's param `type` says which ("cents", "percent", "duration").
 */
export const workflowTools: ToolDef[] = [...workflowCrud, ...workflowVersions, ...workflowRuns, ...workflowCatalog, ...workflowWaiting];
