import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/**
 * The Publishing queue: one task per listing × marketplace of a crosspost / update / delist / relist job in the
 * last 30 days. Read the failures (with the marketplace's error in plain words and what was sent), then retry or
 * discard them.
 */
export const listingsPublishTasks: ToolDef[] = [
  {
    name: 'list_publish_tasks',
    description:
      'List publish tasks (the Publishing queue): one row per listing × marketplace of a crosspost, update, delist ' +
      'or relist job in the last 30 days, newest first. `state` picks the tab: `active` (still running), `failed` ' +
      '(the marketplace refused it and nobody retried or discarded it) or `done` (went through, or a failure that ' +
      'was retried / discarded). A failed task has `failure.headline` / `failure.advice` (the error in plain words) ' +
      'and `sent` (title, price, condition... that was sent). `meta.counts` has the total per state; page with ' +
      '`meta.nextCursor`. Use this to find what to fix before calling retry_publish_tasks.',
    inputSchema: {
      type: 'object',
      properties: {
        state: { type: 'string', enum: ['active', 'failed', 'done'], description: 'Which tab. Default active.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size, default 50.' },
        cursor: { type: 'string', description: '`meta.nextCursor` of the previous page.' },
        platform: { type: 'string', description: 'Only this marketplace id (ebay, poshmark, mercari...).' },
        listingId: { type: 'string', description: 'Only this listing (UUID).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/listings/publish-tasks', args),
  },
  {
    name: 'retry_publish_tasks',
    description:
      'Retry failed publish tasks (ids from list_publish_tasks with state=failed). Each marketplace × action gets a ' +
      'new tracked job through the same checks a bulk action passes (plan limit, monthly crosspost limit, the ' +
      'marketplace\'s own limits). Returns `retried` (task → new bulkJobId) and `skipped` (task → reason: not failed, ' +
      'already live on that marketplace, refused by a limit). Fix the cause first when the failure says what is ' +
      'wrong (a missing field, a title too long): a retry re-sends the listing as it is now. Pass an idempotencyKey ' +
      'on retries of this call.',
    inputSchema: {
      type: 'object',
      properties: {
        taskIds: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 200,
          description: 'Task ids (`id` from list_publish_tasks).',
        },
        confirmOverFreeQuota: {
          type: 'boolean',
          description: 'The seller accepted the marketplace\'s over-quota fee (eBay free tier). Only when they said so.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['taskIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/publish-tasks/retry', body, idempotencyKey);
    },
  },
  {
    name: 'get_bulk_job',
    description:
      'Progress of one bulk job: pass the `bulkJobId` that bulk_crosspost_listings, bulk_delist_listings, ' +
      'bulk_relist_listings or retry_publish_tasks answered with. Returns `status` (queued, running, completed = ' +
      'every item went through, failed = every item failed, partial = finished with some failures), `totalItems`, ' +
      '`completedItems`, `failedItems` (one item is one listing on one marketplace), `lastError` (the latest ' +
      'failure in plain words) and the created / started / finished times. Read-only. To see which listings ' +
      'failed and why, use list_publish_tasks with state=failed.',
    inputSchema: {
      type: 'object',
      properties: {
        bulkJobId: { type: 'string', description: 'The `bulkJobId` a bulk action returned (UUID).' },
      },
      required: ['bulkJobId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/bulk-jobs/${encodeURIComponent((args as { bulkJobId: string }).bulkJobId)}`),
  },
  {
    name: 'discard_publish_task',
    description:
      'Discard one failed publish task: it leaves the failed list as `discarded` and nothing is sent to the ' +
      'marketplace. Do this only when the seller no longer wants that listing on that marketplace (or will fix it ' +
      'by hand). 409 when the task is not failed or was already retried / discarded.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task id (`id` from list_publish_tasks).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['taskId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { taskId, idempotencyKey } = args as { taskId: string; idempotencyKey?: string };
      return apiPost(`/v1/listings/publish-tasks/${encodeURIComponent(taskId)}/discard`, {}, idempotencyKey);
    },
  },
];
