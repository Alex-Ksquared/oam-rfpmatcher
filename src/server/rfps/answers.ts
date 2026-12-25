import "server-only";
import { and, eq } from "drizzle-orm";
import { blocksToMarkdown, isEmpty } from "@/lib/blocks";
import { limitStatus } from "@/lib/limits";
import type { AnswerOrigin, Block, QuestionStatus, SourceUsed } from "@/lib/types";
import { findVerifyMarkers } from "@/lib/verify";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";

export type SaveAnswerInput = {
  questionId: string;
  blocks: Block[];
  origin: AnswerOrigin;
  userId: string | null;
  sourcesUsed?: SourceUsed[];
  reviewerNotes?: string | null;
  /** Shown in version history, for example "Tightened to 250 words". */
  label?: string;
  /** Rejects the save with a 409 when someone else saved a newer version. Generated drafts omit it. */
  expectedVersion?: number;
  /** Autosaves by the same person within a few minutes update the current version instead of adding one. */
  coalesce?: boolean;
};
const COALESCE_MS = 5 * 60_000;

/** The only way answers are written. Keeps counts, markers, versions and status consistent. */
export async function saveAnswer(input: SaveAnswerInput): Promise<{ version: number; status: QuestionStatus }> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [question] = await tx.select().from(t.rfpQuestions).where(eq(t.rfpQuestions.id, input.questionId)).for("update");
    if (!question) throw notFound("Question");
    const [current] = await tx.select().from(t.answers).where(eq(t.answers.rfpQuestionId, input.questionId));
    if (input.expectedVersion !== undefined && input.expectedVersion !== (current?.version ?? 0)) {
      throw new AppError("conflict", "Someone else changed this answer since you opened it.", { version: current?.version ?? 0, updatedBy: current?.updatedBy ?? null });
    }
    const status = limitStatus(input.blocks, question.limits);
    const content = {
      contentBlocks: input.blocks,
      contentMarkdown: blocksToMarkdown(input.blocks),
      origin: input.origin,
      wordCount: status.words,
      limitStatus: status,
      verifyMarkers: findVerifyMarkers(input.blocks),
      sourcesUsed: input.sourcesUsed ?? current?.sourcesUsed ?? [],
      reviewerNotes: input.reviewerNotes === undefined ? (current?.reviewerNotes ?? null) : input.reviewerNotes,
      updatedBy: input.userId,
      updatedAt: new Date(),
    };
    const reuse = input.coalesce && current && current.origin === input.origin && current.updatedBy === input.userId && input.userId !== null && Date.now() - current.updatedAt.getTime() < COALESCE_MS && question.status !== "Approved";
    const version = current ? (reuse ? current.version : current.version + 1) : 1;
    const [answer] = current
      ? await tx.update(t.answers).set({ ...content, version }).where(eq(t.answers.id, current.id)).returning({ id: t.answers.id })
      : await tx.insert(t.answers).values({ ...content, rfpQuestionId: input.questionId, version }).returning({ id: t.answers.id });
    const snapshot = { contentBlocks: input.blocks, origin: input.origin, sourcesUsed: content.sourcesUsed, reviewerNotes: content.reviewerNotes, createdBy: input.userId };
    if (reuse) await tx.update(t.answerVersions).set(snapshot).where(and(eq(t.answerVersions.answerId, answer!.id), eq(t.answerVersions.version, version)));
    else await tx.insert(t.answerVersions).values({ ...snapshot, answerId: answer!.id, version, label: input.label ?? null });

    // Any edit to an approved answer sends it back for approval.
    const next: QuestionStatus = isEmpty(input.blocks) ? "Unreviewed" : question.status === "Needs SME" ? "Needs SME" : "Drafted";
    if (next !== question.status) {
      await tx.update(t.rfpQuestions).set({ status: next }).where(eq(t.rfpQuestions.id, question.id));
      await tx.insert(t.questionStatusEvents).values({ rfpQuestionId: question.id, fromStatus: question.status, toStatus: next, userId: input.userId, reason: question.status === "Approved" ? "Answer edited after approval" : "Answer saved" });
    }
    await tx.update(t.rfpProjects).set({ updatedAt: new Date() }).where(eq(t.rfpProjects.id, question.projectId));
    return { version, status: next };
  });
}
