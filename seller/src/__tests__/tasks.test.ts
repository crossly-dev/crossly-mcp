/**
 * The Tasks extension (tasks.ts): a bulk tool answers with a task only to a signed-in client that declared the
 * extension on that request; the task is a handle on the job the tool already started, read through the job's own
 * /v1 status route as the caller; another account cannot see it; nothing changes for anyone else.
 */
import { describe, expect, it } from 'vitest';

import type { ToolClient, ToolRequest } from '../api.js';
import { handleHostedMcpPost, type HostedKeyValueStore } from '../hosted.js';
import { finalResult, type JobState, MAX_JOBS_PER_TASK, progressMessage, TASK_TOOLS, trackedJobs } from '../tasks.js';
import { ALL_TOOLS } from '../registry.js';
import { envelope, errorOf, MODERN, resultOf } from './_modern.js';

const TASKS = 'io.modelcontextprotocol/tasks';
const DECLARED = { [TASKS]: {} };

function memoryStore() {
  const data = new Map<string, { value: string; ttl: number }>();
  const store: HostedKeyValueStore = {
    get: async (key) => data.get(key)?.value ?? null,
    set: async (key, value, ttl) => void data.set(key, { value, ttl }),
  };
  return { store, data };
}

/** An api that starts bulk job `job-1` and import `imp-1`, and reports whatever `jobs` holds for them. */
function fakeApi() {
  const calls: string[] = [];
  const jobs: Record<string, Record<string, unknown> | undefined> = {
    '/v1/bulk-jobs/job-1': {
      id: 'job-1',
      type: 'crosspost',
      status: 'running',
      totalItems: 10,
      completedItems: 3,
      failedItems: 1,
      lastError: 'Title too long',
      createdAt: '2026-12-28T10:00:00.000Z',
      startedAt: '2026-12-28T10:00:05.000Z',
      finishedAt: null,
    },
    '/v1/imports/imp-1': { id: 'imp-1', status: 'queued', totalCount: 0, importedCount: 0, errorCount: 0 },
  };
  const client: ToolClient = {
    raw: {
      request: async <T>(opts: ToolRequest): Promise<T> => {
        calls.push(`${opts.method} ${opts.path}`);
        if (opts.method === 'POST' && opts.path === '/v1/listings/bulk-crosspost') {
          return { message: 'Queued', bulkJobId: 'job-1' } as T;
        }
        if (opts.method === 'POST' && opts.path === '/v1/listings/bulk-delist') {
          return { message: 'No listings matched the filters.', bulkJobId: null } as T;
        }
        if (opts.method === 'POST' && opts.path === '/v1/imports') {
          return { jobId: 'imp-1', platform: 'ebay', status: 'queued' } as T;
        }
        if (opts.method === 'GET' && opts.path in jobs) {
          const row = jobs[opts.path];
          if (!row) throw Object.assign(new Error('not found'), { status: 404, code: 'not_found' });
          // The two routes answer differently: bulk jobs in the `{ data }` envelope, imports as the bare row.
          return (opts.path.startsWith('/v1/bulk-jobs/') ? { data: row } : row) as T;
        }
        return { ok: true } as T;
      },
    },
  };
  return { client, calls, jobs };
}

interface Ctx {
  client: ToolClient;
  store?: HostedKeyValueStore | null;
}
interface Opts {
  declared?: boolean;
  principal?: string | null;
  name?: string;
  toolsets?: string;
}
const post = (ctx: Ctx, method: string, params: Record<string, unknown>, opts: Opts = {}) =>
  handleHostedMcpPost({
    client: ctx.client,
    principal: opts.principal === undefined ? 'alice' : opts.principal,
    taskStore: ctx.store ?? null,
    toolsets: opts.toolsets ?? 'listings',
    body: {
      jsonrpc: '2.0',
      id: 1,
      method,
      params: { ...params, _meta: envelope(opts.declared === false ? undefined : DECLARED) },
    },
    mcpHeaders: {
      'mcp-protocol-version': MODERN,
      'mcp-method': method,
      ...(opts.name ? { 'mcp-name': opts.name } : {}),
    },
  });

const CROSSPOST = { name: 'bulk_crosspost_listings', arguments: { listingIds: ['l1'], platforms: ['ebay'] } };
const callCrosspost = (ctx: Ctx, opts: Opts = {}) =>
  post(ctx, 'tools/call', CROSSPOST, { name: 'bulk_crosspost_listings', ...opts });
const PLAIN = JSON.stringify({ message: 'Queued', bulkJobId: 'job-1' }, null, 2);

interface TaskResult {
  resultType: string;
  taskId: string;
  status: string;
  statusMessage?: string;
  createdAt: string;
  lastUpdatedAt: string;
  ttlMs: number;
  pollIntervalMs?: number;
  result?: { content: { type: string; text: string }[]; isError?: boolean };
}

describe('Tasks extension: declaration', () => {
  it('is declared in server/discover when the host supplied a store, and not otherwise', async () => {
    const api = fakeApi();
    const withStore = resultOf<{ capabilities: { extensions?: Record<string, unknown> } }>(
      await post({ client: api.client, store: memoryStore().store }, 'server/discover', {}),
    );
    expect(withStore.capabilities.extensions?.[TASKS]).toEqual({});
    const without = resultOf<{ capabilities: { extensions?: Record<string, unknown> } }>(
      await post({ client: api.client }, 'server/discover', {}),
    );
    expect(without.capabilities.extensions ?? {}).not.toHaveProperty(TASKS);
    // Without a store the methods do not exist either.
    const get = await post({ client: api.client }, 'tasks/get', { taskId: 'x' }, { name: 'x' });
    expect(errorOf(get).code).toBe(-32601);
  });

  it('tracks only tools that exist, and none of them changed for it', () => {
    const names = new Set(ALL_TOOLS.map((t) => t.name));
    for (const tool of Object.keys(TASK_TOOLS)) expect(names.has(tool), tool).toBe(true);
    expect(Object.keys(TASK_TOOLS).sort()).toEqual([
      'bulk_crosspost_listings',
      'bulk_delist_listings',
      'bulk_relist_listings',
      'retry_publish_tasks',
      'start_import',
    ]);
  });
});

describe('Tasks extension: who gets a task', () => {
  it('answers a declaring, signed-in client with a task that is stored before the answer', async () => {
    const api = fakeApi();
    const { store, data } = memoryStore();
    const out = await callCrosspost({ client: api.client, store });
    expect(out.status).toBe(200);
    const task = resultOf<TaskResult>(out);
    expect(task.resultType).toBe('task');
    expect(task.status).toBe('working');
    expect(task.taskId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(task.ttlMs).toBe(86_400_000);
    expect(task.pollIntervalMs).toBe(5000);
    expect(Number.isNaN(Date.parse(task.createdAt))).toBe(false);
    expect(task.lastUpdatedAt).toBe(task.createdAt);
    // The job was started exactly once, by the tool's own route.
    expect(api.calls).toEqual(['POST /v1/listings/bulk-crosspost']);
    const stored = data.get(`mcp:task:${task.taskId}`)!;
    expect(stored.ttl).toBe(86_400);
    expect(JSON.parse(stored.value)).toMatchObject({
      principal: 'alice',
      tool: 'bulk_crosspost_listings',
      jobs: [{ kind: 'bulk', id: 'job-1' }],
    });
    // The handle holds no credential.
    expect(stored.value).not.toMatch(/token|bearer|authorization/i);
  });

  it('never answers with a task when the request did not declare the extension', async () => {
    const api = fakeApi();
    const { store, data } = memoryStore();
    const out = await callCrosspost({ client: api.client, store }, { declared: false });
    const result = resultOf<{ resultType: string; content: { text: string }[]; taskId?: string }>(out);
    expect(result.resultType).toBe('complete');
    expect(result.taskId).toBeUndefined();
    expect(result.content[0]!.text).toBe(PLAIN);
    expect(data.size).toBe(0);
  });

  it('answers plainly without an account, without a store, and when the store fails', async () => {
    const api = fakeApi();
    const { store } = memoryStore();
    const failing: HostedKeyValueStore = {
      get: async () => null,
      set: async () => {
        throw new Error('redis down');
      },
    };
    for (const out of [
      await callCrosspost({ client: api.client, store }, { principal: null }),
      await callCrosspost({ client: api.client, store: null }),
      await callCrosspost({ client: api.client, store: failing }),
    ]) {
      const result = resultOf<{ resultType: string; content: { text: string }[] }>(out);
      expect(result.resultType).toBe('complete');
      expect(result.content[0]!.text).toBe(PLAIN);
    }
  });

  it('answers plainly for a tool that starts no job, and for a bulk action that matched nothing', async () => {
    const api = fakeApi();
    const { store, data } = memoryStore();
    const list = await post(
      { client: api.client, store },
      'tools/call',
      { name: 'list_listings', arguments: {} },
      { name: 'list_listings' },
    );
    expect(resultOf<{ resultType: string }>(list).resultType).toBe('complete');
    const nothing = await post(
      { client: api.client, store },
      'tools/call',
      { name: 'bulk_delist_listings', arguments: { listingIds: ['l1'] } },
      { name: 'bulk_delist_listings' },
    );
    expect(resultOf<{ resultType: string }>(nothing).resultType).toBe('complete');
    expect(data.size).toBe(0);
  });

  it('gives an older-revision client the plain answer, whatever it declared in initialize', async () => {
    const api = fakeApi();
    const { store, data } = memoryStore();
    const out = await handleHostedMcpPost({
      client: api.client,
      principal: 'alice',
      taskStore: store,
      toolsets: 'listings',
      body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: CROSSPOST },
    });
    expect(JSON.stringify(out.body)).toBe(
      JSON.stringify({ result: { content: [{ type: 'text', text: PLAIN }] }, jsonrpc: '2.0', id: 3 }),
    );
    expect(data.size).toBe(0);
  });
});

describe('Tasks extension: tasks/get, tasks/cancel, tasks/update', () => {
  async function started() {
    const api = fakeApi();
    const { store } = memoryStore();
    const ctx = { client: api.client, store };
    const { taskId } = resultOf<TaskResult>(await callCrosspost(ctx));
    api.calls.length = 0;
    return { api, ctx, taskId };
  }

  it('reads the job through its own /v1 route as the caller and reports progress while it runs', async () => {
    const { api, ctx, taskId } = await started();
    const out = await post(ctx, 'tasks/get', { taskId }, { name: taskId });
    const task = resultOf<TaskResult>(out);
    expect(api.calls).toEqual(['GET /v1/bulk-jobs/job-1']);
    expect(task.resultType).toBe('complete');
    expect(task.taskId).toBe(taskId);
    expect(task.status).toBe('working');
    expect(task.statusMessage).toBe('3 of 10 done, 1 failed.');
    expect(task.result).toBeUndefined();
    expect(Date.parse(task.lastUpdatedAt)).toBeGreaterThanOrEqual(Date.parse(task.createdAt));
  });

  it('completes with the job outcome and the first answer once the job is finished', async () => {
    const { api, ctx, taskId } = await started();
    api.jobs['/v1/bulk-jobs/job-1'] = {
      ...api.jobs['/v1/bulk-jobs/job-1'],
      status: 'partial',
      completedItems: 9,
      finishedAt: '2026-12-28T10:03:00.000Z',
    };
    const task = resultOf<TaskResult>(await post(ctx, 'tasks/get', { taskId }, { name: taskId }));
    expect(task.status).toBe('completed');
    expect(task.result!.isError).toBeUndefined();
    const body = JSON.parse(task.result!.content[0]!.text);
    expect(body).toEqual({
      tool: 'bulk_crosspost_listings',
      summary: '9 of 10 done, 1 failed.',
      jobs: [
        {
          kind: 'bulk',
          id: 'job-1',
          status: 'partial',
          totalItems: 10,
          completedItems: 9,
          failedItems: 1,
          lastError: 'Title too long',
        },
      ],
      started: { message: 'Queued', bulkJobId: 'job-1' },
    });
  });

  it('reports a job where everything failed as a completed task with a tool error, never a failed task', async () => {
    const { api, ctx, taskId } = await started();
    api.jobs['/v1/bulk-jobs/job-1'] = { ...api.jobs['/v1/bulk-jobs/job-1'], status: 'failed', failedItems: 10 };
    const task = resultOf<TaskResult>(await post(ctx, 'tasks/get', { taskId }, { name: taskId }));
    expect(task.status).toBe('completed');
    expect(task.result!.isError).toBe(true);
  });

  it('keeps working, saying why, when the status cannot be read; a vanished job ends the task', async () => {
    const { api, ctx, taskId } = await started();
    const real = ctx.client.raw.request;
    ctx.client.raw.request = async () => {
      throw Object.assign(new Error('missing scope listings:read'), { status: 403, code: 'insufficient_scope' });
    };
    const refused = resultOf<TaskResult>(await post(ctx, 'tasks/get', { taskId }, { name: taskId }));
    expect(refused.status).toBe('working');
    expect(refused.statusMessage).toMatch(/missing scope listings:read/);
    ctx.client.raw.request = real;
    api.jobs['/v1/bulk-jobs/job-1'] = undefined;
    const gone = resultOf<TaskResult>(await post(ctx, 'tasks/get', { taskId }, { name: taskId }));
    expect(gone.status).toBe('completed');
    expect(gone.result!.isError).toBe(true);
  });

  it('tells another account, and anyone asking for an id that never existed, the same thing: not found', async () => {
    const { api, ctx, taskId } = await started();
    const unknown = '00000000-0000-4000-8000-000000000000';
    const answers = [
      await post(ctx, 'tasks/get', { taskId }, { name: taskId, principal: 'bob' }),
      await post(ctx, 'tasks/get', { taskId }, { name: taskId, principal: null }),
      await post(ctx, 'tasks/get', { taskId: unknown }, { name: unknown }),
      await post(ctx, 'tasks/get', { taskId: 'not-a-task-id' }, { name: 'not-a-task-id' }),
      await post(ctx, 'tasks/cancel', { taskId }, { name: taskId, principal: 'bob' }),
      await post(ctx, 'tasks/update', { taskId, inputResponses: {} }, { name: taskId, principal: 'bob' }),
    ];
    for (const out of answers) expect(errorOf(out).code).toBe(-32602);
    expect(new Set(answers.map((a) => errorOf(a).message)).size).toBe(1);
    // No job was read for any of them.
    expect(api.calls).toEqual([]);
  });

  it('refuses the task methods to a request that did not declare the extension (-32021)', async () => {
    const { ctx, taskId } = await started();
    for (const method of ['tasks/get', 'tasks/cancel']) {
      const out = await post(ctx, method, { taskId }, { name: taskId, declared: false });
      expect(out.status, method).toBe(400);
      expect(errorOf(out).code, method).toBe(-32021);
    }
  });

  it('requires the Mcp-Name header to carry the task id (-32020)', async () => {
    const { ctx, taskId } = await started();
    const out = await post(ctx, 'tasks/get', { taskId });
    expect(out.status).toBe(400);
    expect(errorOf(out).code).toBe(-32020);
  });

  it('acknowledges cancel and update with an empty result and leaves the job alone', async () => {
    const { api, ctx, taskId } = await started();
    for (const [method, params] of [
      ['tasks/cancel', { taskId }],
      ['tasks/update', { taskId, inputResponses: {} }],
    ] as const) {
      const out = await post(ctx, method, params, { name: taskId });
      expect(out.status, method).toBe(200);
      const { _meta: _ignored, ...result } = resultOf<Record<string, unknown>>(out);
      expect(result, method).toEqual({ resultType: 'complete' });
    }
    expect(api.calls).toEqual([]);
    // Still the job's real state afterwards: cancellation is cooperative and these jobs cannot be stopped.
    const task = resultOf<TaskResult>(await post(ctx, 'tasks/get', { taskId }, { name: taskId }));
    expect(task.status).toBe('working');
  });

  it('has no tasks/list', async () => {
    const { ctx } = await started();
    const out = await post(ctx, 'tasks/list', {});
    expect(out.status).toBe(404);
    expect(errorOf(out).code).toBe(-32601);
  });

  it('tracks an import through /v1/imports/:id', async () => {
    const api = fakeApi();
    const { store } = memoryStore();
    const ctx = { client: api.client, store };
    const created = await post(
      ctx,
      'tools/call',
      { name: 'start_import', arguments: { platform: 'ebay' } },
      { name: 'start_import', toolsets: 'directory' },
    );
    const { taskId, resultType } = resultOf<TaskResult>(created);
    expect(resultType).toBe('task');
    const queued = resultOf<TaskResult>(await post(ctx, 'tasks/get', { taskId }, { name: taskId }));
    expect(queued.status).toBe('working');
    expect(queued.statusMessage).toBe('Queued.');
    api.jobs['/v1/imports/imp-1'] = {
      id: 'imp-1',
      status: 'completed',
      totalCount: 40,
      importedCount: 38,
      errorCount: 2,
    };
    const done = resultOf<TaskResult>(await post(ctx, 'tasks/get', { taskId }, { name: taskId }));
    expect(done.status).toBe('completed');
    expect(JSON.parse(done.result!.content[0]!.text).jobs).toEqual([
      { kind: 'import', id: 'imp-1', status: 'completed', totalItems: 40, completedItems: 38, failedItems: 2 },
    ]);
    expect(api.calls.filter((c) => c.startsWith('GET'))).toEqual(['GET /v1/imports/imp-1', 'GET /v1/imports/imp-1']);
  });
});

describe('trackedJobs', () => {
  it('finds the job ids each tool answers with, enveloped or not', () => {
    expect(trackedJobs('bulk_delist_listings', { bulkJobId: 'j1' })).toEqual([{ kind: 'bulk', id: 'j1' }]);
    expect(trackedJobs('bulk_relist_listings', { data: { bulkJobId: 'j2' } })).toEqual([{ kind: 'bulk', id: 'j2' }]);
    expect(trackedJobs('start_import', { jobId: 'i1', status: 'queued' })).toEqual([{ kind: 'import', id: 'i1' }]);
    expect(
      trackedJobs('retry_publish_tasks', {
        data: {
          retried: [
            { taskId: 't1', bulkJobId: 'j1' },
            { taskId: 't2', bulkJobId: 'j1' },
            { taskId: 't3', bulkJobId: 'j2' },
          ],
          skipped: [{ taskId: 't4', reason: 'not_failed' }],
        },
      }),
    ).toEqual([
      { kind: 'bulk', id: 'j1' },
      { kind: 'bulk', id: 'j2' },
    ]);
  });

  it('is null when there is nothing to track, for an unknown tool, and past the job limit', () => {
    expect(trackedJobs('bulk_delist_listings', { bulkJobId: null })).toBeNull();
    expect(trackedJobs('retry_publish_tasks', { data: { retried: [], skipped: [] } })).toBeNull();
    expect(trackedJobs('list_listings', { bulkJobId: 'j1' })).toBeNull();
    expect(trackedJobs('start_import', 'queued')).toBeNull();
    const many = Array.from({ length: MAX_JOBS_PER_TASK + 1 }, (_, i) => ({ taskId: `t${i}`, bulkJobId: `j${i}` }));
    expect(trackedJobs('retry_publish_tasks', { data: { retried: many } })).toBeNull();
  });
});

describe('progressMessage and finalResult', () => {
  const job = (over: Partial<JobState>): JobState => ({
    kind: 'bulk',
    id: 'j',
    status: 'running',
    total: 0,
    done: 0,
    failed: 0,
    error: null,
    updatedAt: null,
    ...over,
  });

  it('sums every job of the task', () => {
    expect(progressMessage([job({ status: 'queued' })])).toBe('Queued.');
    expect(progressMessage([job({})])).toBe('Starting.');
    expect(progressMessage([job({ total: 4, done: 1 }), job({ total: 6, done: 6 })])).toBe('7 of 10 done.');
    expect(progressMessage([job({ total: 4, done: 1, failed: 2 })])).toBe('1 of 4 done, 2 failed.');
  });

  it('is a tool error only when nothing went through', () => {
    const record = { tool: 'retry_publish_tasks' };
    const mixed = finalResult(record, [job({ status: 'failed', total: 1, failed: 1 }), job({ status: 'completed' })]);
    expect(mixed.isError).toBeUndefined();
    expect(finalResult(record, [job({ status: 'failed' }), job({ status: 'missing', missing: true })]).isError).toBe(
      true,
    );
  });
});
