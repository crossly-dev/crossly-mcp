/**
 * The MCP Tasks extension (`io.modelcontextprotocol/tasks`, SEP-2663) on the hosted endpoint: a long bulk action
 * answers with a task handle the client polls, instead of "started, here is a job id".
 *
 * ── A TASK IS A HANDLE ON A JOB THAT ALREADY EXISTS ──────────────────
 * Nothing new runs here. The bulk tools already start a tracked job in the api (a bulk job or an import job) and
 * answer with its id. For a client that declared the extension on that request, the answer becomes a task that
 * points at those jobs; `tasks/get` reads each job's own status endpoint (`GET /v1/bulk-jobs/:id`,
 * `GET /v1/imports/:id`) AS THE CALLER, so the job's ownership check and the token's scopes apply on every poll, and
 * translates what it reads. A client that did not declare the extension gets the plain answer it always got.
 *
 * ── THE HANDLE ───────────────────────────────────────────────────────
 * A random UUID, kept with what it points at in the shared store the host supplies (Redis in the api, so either api
 * container resolves it), for 24 hours, and bound to the account that created it: another account presenting the
 * id is told the task does not exist, the same answer as for an id that never did.
 *
 * ── WHAT THE EXTENSION'S OTHER METHODS DO ────────────────────────────
 *   - `tasks/cancel`: acknowledged, as the spec requires, and not acted on. Cancellation is cooperative there ("the
 *     server is not obligated to stop the work"), and none of these jobs can be stopped once queued; the task keeps
 *     reporting the job's real state.
 *   - `tasks/update`: acknowledged; these tasks never ask for input.
 *
 * Framework-free like the rest of the hosted path: the store is two functions.
 */
import { randomUUID } from 'node:crypto';

import type { CallToolResult } from '@modelcontextprotocol/server';
import {
  type CreateTaskParams,
  type DetailedTask,
  type Task,
  type TaskAccess,
  type TaskStore,
} from '@modelcontextprotocol/server/ext/tasks';

import { apiGet } from './api.js';
import { toolErrorText } from './server.js';

/** What the host gives the hosted endpoint to remember a task: a shared key-value store with expiry. */
export interface HostedKeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
}

/** How long a task handle is kept. The jobs behind it finish (or are closed as stuck) within hours. */
export const TASK_TTL_MS = 24 * 60 * 60 * 1000;
/** How often a client should poll: the interval the app's own progress view uses. */
export const TASK_POLL_INTERVAL_MS = 5000;
/** A task tracks at most this many jobs (retry_publish_tasks starts one per marketplace × action). */
export const MAX_JOBS_PER_TASK = 12;
/** The tool's own answer is kept with the task up to this size, and returned with the final result. */
const MAX_STARTED_CHARS = 16_000;

export interface JobRef {
  kind: 'bulk' | 'import';
  id: string;
}

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const idOf = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : null);

/** A route's answer, with or without the `{ data }` envelope. */
const unwrapped = (result: unknown): Record<string, unknown> | null => {
  const top = asRecord(result);
  return asRecord(top?.data) ?? top;
};

const oneBulkJob = (result: unknown): JobRef[] => {
  const id = idOf(unwrapped(result)?.bulkJobId) ?? idOf(asRecord(result)?.bulkJobId);
  return id ? [{ kind: 'bulk', id }] : [];
};

/**
 * The tools whose answer names a tracked job, and where in the answer the id is. A tool that is not here, or an
 * answer that names no job (nothing matched, everything skipped), is never turned into a task.
 */
export const TASK_TOOLS: Readonly<Record<string, (result: unknown) => JobRef[]>> = {
  bulk_crosspost_listings: oneBulkJob,
  bulk_delist_listings: oneBulkJob,
  bulk_relist_listings: oneBulkJob,
  retry_publish_tasks: (result) => {
    const retried = unwrapped(result)?.retried;
    if (!Array.isArray(retried)) return [];
    const ids = new Set<string>();
    for (const row of retried) {
      const id = idOf(asRecord(row)?.bulkJobId);
      if (id) ids.add(id);
    }
    return [...ids].map((id) => ({ kind: 'bulk' as const, id }));
  },
  start_import: (result) => {
    const id = idOf(unwrapped(result)?.jobId);
    return id ? [{ kind: 'import', id }] : [];
  },
};

/** The jobs a tool's answer started, when the tool is one that can be tracked and the set is small enough. */
export function trackedJobs(tool: string, result: unknown): JobRef[] | null {
  const jobs = TASK_TOOLS[tool]?.(result) ?? [];
  return jobs.length > 0 && jobs.length <= MAX_JOBS_PER_TASK ? jobs : null;
}

/** What is kept for a task. */
interface TaskRecord {
  v: 1;
  principal: string;
  tool: string;
  jobs: JobRef[];
  createdAt: string;
  ttlMs: number;
  pollIntervalMs: number;
  /** The tool's own answer (what a client without the extension receives), when small enough to keep. */
  started?: unknown;
}

/** A job as its status endpoint reports it, reduced to what the task needs. */
export interface JobState {
  kind: JobRef['kind'];
  id: string;
  status: string;
  total: number;
  done: number;
  failed: number;
  error: string | null;
  updatedAt: string | null;
  /** The job no longer exists (or was never this account's). */
  missing?: true;
}

const FINISHED = new Set(['completed', 'failed', 'partial', 'cancelled', 'canceled']);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Read one job as the caller, through the same /v1 route a tool would use. */
async function readJob(job: JobRef): Promise<JobState> {
  const path = job.kind === 'bulk' ? '/v1/bulk-jobs/' : '/v1/imports/';
  let row: Record<string, unknown> | null;
  try {
    row = unwrapped(await apiGet(`${path}${encodeURIComponent(job.id)}`));
  } catch (err) {
    if ((err as { status?: unknown }).status === 404) row = null;
    else throw err;
  }
  if (!row) {
    return {
      kind: job.kind,
      id: job.id,
      status: 'missing',
      total: 0,
      done: 0,
      failed: 0,
      error: null,
      updatedAt: null,
      missing: true,
    };
  }
  return job.kind === 'bulk'
    ? {
        kind: 'bulk',
        id: job.id,
        status: str(row.status) ?? 'queued',
        total: num(row.totalItems),
        done: num(row.completedItems),
        failed: num(row.failedItems),
        error: str(row.lastError),
        updatedAt: str(row.finishedAt) ?? str(row.startedAt) ?? str(row.createdAt),
      }
    : {
        kind: 'import',
        id: job.id,
        status: str(row.status) ?? 'queued',
        total: num(row.totalCount),
        done: num(row.importedCount),
        failed: num(row.errorCount),
        error: str(row.lastError),
        updatedAt: str(row.finishedAt) ?? str(row.updatedAt) ?? str(row.startedAt) ?? str(row.createdAt),
      };
}

const finished = (job: JobState): boolean => job.missing === true || FINISHED.has(job.status);

/** "12 of 40 done, 3 failed", over every job of the task. */
export function progressMessage(jobs: readonly JobState[]): string {
  const total = jobs.reduce((n, j) => n + j.total, 0);
  const done = jobs.reduce((n, j) => n + j.done, 0);
  const failed = jobs.reduce((n, j) => n + j.failed, 0);
  if (total === 0) return jobs.every((j) => j.status === 'queued') ? 'Queued.' : 'Starting.';
  return `${done} of ${total} done${failed ? `, ${failed} failed` : ''}.`;
}

/**
 * The final `tools/call` result of a finished task: every job's outcome, next to the tool's own first answer. A
 * job that failed is a tool-level failure (`isError`), never a failed TASK: the spec keeps `failed` for protocol
 * errors, and the job did run.
 */
export function finalResult(record: Pick<TaskRecord, 'tool' | 'started'>, jobs: readonly JobState[]): CallToolResult {
  const nothingWentThrough = jobs.every((j) => j.missing === true || j.status === 'failed');
  const body = {
    tool: record.tool,
    summary: progressMessage(jobs),
    jobs: jobs.map((j) => ({
      kind: j.kind,
      id: j.id,
      status: j.status,
      totalItems: j.total,
      completedItems: j.done,
      failedItems: j.failed,
      ...(j.error ? { lastError: j.error } : {}),
    })),
    ...(record.started !== undefined ? { started: record.started } : {}),
  };
  return {
    content: [{ type: 'text', text: JSON.stringify(body, null, 2) }],
    ...(nothingWentThrough ? { isError: true } : {}),
  };
}

const KEY_PREFIX = 'mcp:task:';
/** A task id is a UUID; anything else never reaches the store. */
const TASK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The SDK's task store over the host's key-value store and the jobs' own status routes. One per request: it reads
 * the jobs through the client in scope (api.ts runWithClient), which is the caller of that request.
 */
export class JobTaskStore implements TaskStore {
  constructor(private readonly kv: HostedKeyValueStore) {}

  async create(params: CreateTaskParams): Promise<Task> {
    const context = params.context ?? {};
    const jobs = context.jobs as JobRef[] | undefined;
    if (!params.principal || typeof context.tool !== 'string' || !jobs?.length) {
      // Never an unbound task: its id would be the only credential.
      throw new Error('a task needs an account, a tool and at least one job');
    }
    const ttlMs = params.ttlMs ?? TASK_TTL_MS;
    const createdAt = new Date().toISOString();
    const started = context.started;
    const record: TaskRecord = {
      v: 1,
      principal: params.principal,
      tool: context.tool,
      jobs,
      createdAt,
      ttlMs,
      pollIntervalMs: params.pollIntervalMs ?? TASK_POLL_INTERVAL_MS,
      ...(started !== undefined && JSON.stringify(started).length <= MAX_STARTED_CHARS ? { started } : {}),
    };
    const taskId = randomUUID();
    // Awaited: the spec forbids answering with a task before `tasks/get` for it would resolve.
    await this.kv.set(`${KEY_PREFIX}${taskId}`, JSON.stringify(record), Math.ceil(ttlMs / 1000));
    return {
      taskId,
      status: 'working',
      statusMessage: 'Started.',
      createdAt,
      lastUpdatedAt: createdAt,
      ttlMs,
      pollIntervalMs: record.pollIntervalMs,
    };
  }

  /** The record of a task this caller may see, or undefined (unknown, expired, or another account's). */
  private async load(taskId: string, access?: TaskAccess): Promise<TaskRecord | undefined> {
    if (!TASK_ID.test(taskId) || !access?.principal) return undefined;
    const raw = await this.kv.get(`${KEY_PREFIX}${taskId}`);
    if (!raw) return undefined;
    let record: TaskRecord;
    try {
      record = JSON.parse(raw) as TaskRecord;
    } catch {
      return undefined; // not something this code wrote
    }
    if (record.v !== 1 || record.principal !== access.principal || !Array.isArray(record.jobs)) return undefined;
    return record;
  }

  async get(taskId: string, access?: TaskAccess): Promise<DetailedTask | undefined> {
    const record = await this.load(taskId, access);
    if (!record) return undefined;
    const base = {
      taskId,
      createdAt: record.createdAt,
      ttlMs: record.ttlMs,
      pollIntervalMs: record.pollIntervalMs,
    };
    let jobs: JobState[];
    try {
      jobs = await Promise.all(record.jobs.map(readJob));
    } catch (err) {
      // The status could not be read this time (a missing scope, a rate limit, an outage): the job is unaffected,
      // so the task is still working and says why it has nothing newer.
      return {
        ...base,
        status: 'working',
        statusMessage: `Progress could not be read: ${toolErrorText(err).split('\n')[0]}`,
        lastUpdatedAt: new Date().toISOString(),
      };
    }
    // The newest moment any job reports, never before the task itself was created.
    const lastUpdatedAt = jobs
      .map((j) => j.updatedAt)
      .filter((t): t is string => t !== null && !Number.isNaN(Date.parse(t)))
      .reduce(
        (latest, t) => (Date.parse(t) > Date.parse(latest) ? new Date(t).toISOString() : latest),
        record.createdAt,
      );
    if (!jobs.every(finished)) {
      return { ...base, status: 'working', statusMessage: progressMessage(jobs), lastUpdatedAt };
    }
    return {
      ...base,
      status: 'completed',
      statusMessage: progressMessage(jobs),
      lastUpdatedAt,
      result: finalResult(record, jobs) as unknown as Record<string, unknown>,
    };
  }

  /** These tasks never ask for input: an update for a task the caller may see is acknowledged and ignored. */
  async update(taskId: string, _inputResponses: unknown, access?: TaskAccess): Promise<boolean> {
    return (await this.load(taskId, access)) !== undefined;
  }

  /** Acknowledged, not acted on: the jobs cannot be stopped once queued (see the docblock). */
  async cancel(taskId: string, access?: TaskAccess): Promise<boolean> {
    return (await this.load(taskId, access)) !== undefined;
  }
}
