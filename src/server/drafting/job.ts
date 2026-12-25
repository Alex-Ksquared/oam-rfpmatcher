import "server-only";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";
import type { JobContext } from "@/server/jobs";
import type { JobPayloads } from "@/server/jobs/registry";
import { getProject } from "@/server/rfps/projects";
import { draftQuestion, unansweredIds } from "./service";

const PARALLEL = 4;

export async function run(payload: JobPayloads["draft"], ctx: JobContext): Promise<Record<string, unknown>> {
  const project = await getProject(payload.projectId);
  let ids = payload.questionIds?.length ? payload.questionIds : await unansweredIds(project.id);
  if (ctx.attempt > 1 && payload.questionIds?.length) ids = await notYetDrafted(ids, ctx.jobId);
  const pending = [...ids];
  const failures: unknown[] = [], conflicts: string[] = [];
  let drafted = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let id = pending.shift(); id; id = pending.shift()) {
      try { await draftQuestion(project.id, id, payload.control ?? { type: "generate" }, ctx.userId, project); drafted++; } catch (error) {
        // An edit made while the draft was being written wins over the draft.
        if (error instanceof AppError && error.code === "conflict") conflicts.push(id);
        else failures.push(error);
      }
      await ctx.progress((drafted + failures.length + conflicts.length) / ids.length, `Drafted ${drafted} of ${ids.length} answers`);
    }
  }));
  if (conflicts.length && ids.length === 1) throw Object.assign(new Error("Someone edited this answer while the draft was being written. The edit was kept."), { retryable: false });
  if (failures.length) {
    const first = failures[0] as Error & { retryable?: boolean };
    throw Object.assign(new Error(ids.length > 1 ? `${failures.length} of ${ids.length} answers could not be drafted. ${first.message}` : first.message), { retryable: !(first instanceof AppError) && first.retryable !== false });
  }
  return { drafted, skipped: conflicts.length };
}

/** On a retry, leaves alone the answers the earlier attempt already saved. */
async function notYetDrafted(ids: string[], jobId: string): Promise<string[]> {
  if (!z.uuid().safeParse(jobId).success) return ids;
  const db = await getDb();
  const [job] = await db.select({ createdAt: t.jobs.createdAt }).from(t.jobs).where(eq(t.jobs.id, jobId));
  if (!job) return ids;
  const rows = await db.select({ id: t.answers.rfpQuestionId, updatedAt: t.answers.updatedAt }).from(t.answers).where(inArray(t.answers.rfpQuestionId, ids));
  const done = new Set(rows.filter((r) => r.updatedAt > job.createdAt).map((r) => r.id));
  return ids.filter((id) => !done.has(id));
}
