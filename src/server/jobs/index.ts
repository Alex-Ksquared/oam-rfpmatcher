import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, queryRows, t } from "@/server/db";
import { handlers, type JobPayloads, type JobType } from "./registry";

export type JobContext = {
  jobId: string;
  userId: string | null;
  /** 1 on the first try. */
  attempt: number;
  progress: (fraction: number, message?: string) => Promise<void>;
};
const CONCURRENCY = 3;
const STALE_MINUTES = 5;
const store = globalThis as unknown as { __oamWorker?: { active: number; timer?: NodeJS.Timeout } };
const worker = (store.__oamWorker ??= { active: 0 });

/** Queues a job and wakes the in-process worker. Returns the job id for GET /api/jobs/[id]. */
export async function enqueue<T extends JobType>(type: T, payload: JobPayloads[T], options: { userId?: string | null; delayMs?: number } = {}): Promise<string> {
  const db = await getDb();
  const [job] = await db.insert(t.jobs).values({ type, payload, createdBy: options.userId ?? null, runAfter: new Date(Date.now() + (options.delayMs ?? 0)) }).returning({ id: t.jobs.id });
  startWorker();
  if (!options.delayMs) void pump();
  return job!.id;
}

export function startWorker(): void {
  if (worker.timer) return;
  worker.timer = setInterval(() => void pump(), 3_000);
  worker.timer.unref?.();
}

async function pump(): Promise<void> {
  while (worker.active < CONCURRENCY) {
    worker.active++;
    const job = await claim().catch((error) => { console.error("Job claim failed", error); return null; });
    if (!job) { worker.active--; return; }
    void run(job).finally(() => { worker.active--; void pump(); });
  }
}

type Claimed = { id: string; type: JobType; payload: never; attempts: number; max_attempts: number; created_by: string | null };
async function claim(): Promise<Claimed | null> {
  const db = await getDb();
  // Jobs whose process died are picked up again once their heartbeat goes quiet.
  const rows = await queryRows<Claimed>(db, sql`
    update jobs set status = 'running', attempts = attempts + 1, heartbeat_at = now(), error = null
    where id = (
      select id from jobs
      where (status = 'queued' and run_after <= now())
         or (status = 'running' and heartbeat_at < now() - make_interval(mins => ${STALE_MINUTES}))
      order by created_at limit 1 for update skip locked
    ) returning id, type, payload, attempts, max_attempts, created_by`);
  return rows[0] ?? null;
}

async function run(job: Claimed): Promise<void> {
  const db = await getDb();
  const patch = (values: Partial<typeof t.jobs.$inferInsert>) => db.update(t.jobs).set(values).where(and(eq(t.jobs.id, job.id), eq(t.jobs.status, "running")));
  const heartbeat = setInterval(() => void patch({ heartbeatAt: new Date() }).catch(() => {}), 30_000);
  try {
    const { run: handler } = await handlers[job.type]();
    const result = await (handler as (p: unknown, c: JobContext) => Promise<Record<string, unknown> | void>)(job.payload, {
      jobId: job.id, userId: job.created_by, attempt: job.attempts,
      progress: async (fraction, message) => { await patch({ progress: Math.min(1, Math.max(0, fraction)), ...(message && { message }), heartbeatAt: new Date() }); },
    });
    await patch({ status: "succeeded", progress: 1, result: result ?? {}, finishedAt: new Date() });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Job ${job.type} ${job.id} failed on attempt ${job.attempts}:`, message);
    const final = job.attempts >= job.max_attempts || (error as { retryable?: boolean }).retryable === false;
    await patch(final ? { status: "failed", error: message, finishedAt: new Date() } : { status: "queued", error: message, runAfter: new Date(Date.now() + 2 ** job.attempts * 2_000) });
  } finally {
    clearInterval(heartbeat);
  }
}

/** Runs a job's handler directly, without the queue. Used by the demo seed and by tests. */
export async function runNow<T extends JobType>(type: T, payload: JobPayloads[T], userId: string | null = null): Promise<Record<string, unknown> | void> {
  const { run: handler } = await handlers[type]();
  return (handler as (p: JobPayloads[T], c: JobContext) => Promise<Record<string, unknown> | void>)(payload, { jobId: "inline", userId, attempt: 1, progress: async () => {} });
}

/** Throw this when a retry can't help, for example when a file is unreadable. */
export class PermanentJobError extends Error { readonly retryable = false; }
