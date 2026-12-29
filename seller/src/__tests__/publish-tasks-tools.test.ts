/** The Publishing queue tools map onto /v1/listings/publish-tasks, /retry and /:id/discard. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingsPublishTasks } = await import('../tools/listings/publish-tasks.js');
const { listingsTools } = await import('../tools/listings.js');
const tool = (name: string) => listingsPublishTasks.find((t) => t.name === name)!;

describe('publish tasks tools', () => {
  it('are part of the listings tools', () => {
    const names = listingsTools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['list_publish_tasks', 'retry_publish_tasks', 'discard_publish_task']));
  });

  it('list_publish_tasks passes the filters as the query', async () => {
    calls.length = 0;
    await tool('list_publish_tasks').handler({ state: 'failed', limit: 10 });
    expect(calls).toEqual([{ m: 'GET', path: '/v1/listings/publish-tasks', arg: { state: 'failed', limit: 10 } }]);
  });

  it('retry_publish_tasks posts the ids and keeps the idempotency key out of the body', async () => {
    calls.length = 0;
    await tool('retry_publish_tasks').handler({ taskIds: ['a', 'b'], idempotencyKey: 'k1' });
    expect(calls).toEqual([{ m: 'POST', path: '/v1/listings/publish-tasks/retry', arg: { taskIds: ['a', 'b'] }, key: 'k1' }]);
    expect(tool('retry_publish_tasks').inputSchema).toMatchObject({ required: ['taskIds'] });
  });

  it('get_bulk_job reads the job by id, and stays out of the default (directory) tools', async () => {
    calls.length = 0;
    await tool('get_bulk_job').handler({ bulkJobId: 'job 1' });
    expect(calls).toEqual([{ m: 'GET', path: '/v1/bulk-jobs/job%201', arg: undefined }]);
    expect(listingsTools.map((t) => t.name)).toContain('get_bulk_job');
    // The default list itself is pinned tool by tool in views.test.ts (directory-tools.fingerprints.json): importing
    // directory.js here would load every tool module against this file's partial api.js mock.
    const pinned = JSON.parse(
      readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/directory-tools.fingerprints.json'), 'utf8'),
    ) as unknown;
    expect(JSON.stringify(pinned)).not.toContain('"get_bulk_job"');
  });

  it('discard_publish_task url-encodes the id', async () => {
    calls.length = 0;
    await tool('discard_publish_task').handler({ taskId: 't 1' });
    expect(calls).toEqual([{ m: 'POST', path: '/v1/listings/publish-tasks/t%201/discard', arg: {}, key: undefined }]);
  });
});
