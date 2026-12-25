import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { can } from "@/lib/permissions";
import { truncate } from "@/lib/text";
import type { AnswerOrigin, Block, Limits, MatchDTO, ProjectStatus, QuestionStatus, ResponseType, SourceUsed, SubQuestion } from "@/lib/types";
import { factVerification } from "@/lib/verify";
import { isEmpty } from "@/lib/blocks";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import type { DraftMatch } from "@/server/drafting/context";
import { applyGuardrails } from "@/server/drafting/guardrails";
import { AppError, notFound } from "@/server/errors";
import { getMatches } from "@/server/matching/service";
import { getSettings, listStrategies, strategyLabel } from "@/server/settings";
import { listComments, type CommentView } from "./comments";
import { saveAnswer } from "./answers";

export type NavQuestion = {
  id: string; number: string; text: string; sectionPath: string[]; status: QuestionStatus; assigneeId: string | null; matchState: "none" | "queued" | "matched" | "preliminary";
  topScore: number | null; noStrongMatch: boolean; verifyCount: number; overLimit: string | null; answered: boolean; openComments: number;
};
export type Workbench = {
  project: { id: string; title: string; prospect: string; rfpId: string | null; strategyName: string; dueDate: string | null; status: ProjectStatus };
  questions: NavQuestion[];
  users: { id: string; name: string }[];
  strategies: string[];
  bankIsEmpty: boolean;
  /** A match or draft job still working on this project. */
  activeJobId: string | null;
};
export type VersionView = { version: number; origin: AnswerOrigin; label: string | null; createdBy: string | null; createdAt: string };
export type QuestionDetail = {
  id: string; number: string; text: string; sectionPath: string[]; subQuestions: SubQuestion[]; instructions: string | null; limits: Limits; responseType: ResponseType; templateBlocks: Block[];
  status: QuestionStatus; assigneeId: string | null; noStrongMatch: boolean; matchState: NavQuestion["matchState"];
  answer: { blocks: Block[]; version: number; origin: AnswerOrigin; sourcesUsed: SourceUsed[]; reviewerNotes: string | null; updatedBy: string | null; updatedAt: string } | null;
  /** `insertBlocks` is the historical answer with unsupported figures, staff names and other clients' names already marked. */
  matches: (MatchDTO & { insertBlocks: Block[]; guardNotes: string[] })[];
  comments: CommentView[];
  versions: VersionView[];
  events: { from: QuestionStatus; to: QuestionStatus; reason: string | null; by: string | null; at: string }[];
};

export async function getWorkbench(projectId: string): Promise<Workbench> {
  const db = await getDb();
  const [row] = await db.select({ project: t.rfpProjects, strategyName: t.strategies.name }).from(t.rfpProjects).leftJoin(t.strategies, eq(t.strategies.id, t.rfpProjects.strategyId)).where(eq(t.rfpProjects.id, projectId));
  if (!row) throw notFound("RFP");
  const [questions, scores, comments, users, strategies, bank, jobs] = await Promise.all([
    db.select({ q: t.rfpQuestions, limitStatus: t.answers.limitStatus, verifyMarkers: t.answers.verifyMarkers, wordCount: t.answers.wordCount }).from(t.rfpQuestions).leftJoin(t.answers, eq(t.answers.rfpQuestionId, t.rfpQuestions.id)).where(eq(t.rfpQuestions.projectId, projectId)).orderBy(asc(t.rfpQuestions.orderIndex)),
    db.select({ id: t.matches.rfpQuestionId, top: sql<number>`max(${t.matches.scorePct})`.mapWith(Number) }).from(t.matches).innerJoin(t.rfpQuestions, eq(t.rfpQuestions.id, t.matches.rfpQuestionId)).where(eq(t.rfpQuestions.projectId, projectId)).groupBy(t.matches.rfpQuestionId),
    db.select({ id: t.comments.rfpQuestionId, n: sql<number>`count(*)`.mapWith(Number) }).from(t.comments).innerJoin(t.rfpQuestions, eq(t.rfpQuestions.id, t.comments.rfpQuestionId)).where(and(eq(t.rfpQuestions.projectId, projectId), sql`${t.comments.resolvedAt} is null`)).groupBy(t.comments.rfpQuestionId),
    db.select({ id: t.users.id, name: t.users.name }).from(t.users).where(eq(t.users.status, "active")).orderBy(asc(t.users.name)),
    listStrategies({ activeOnly: true }),
    db.select({ id: t.qaPairs.id }).from(t.qaPairs).limit(1),
    db.select({ id: t.jobs.id }).from(t.jobs).where(and(inArray(t.jobs.type, ["match", "draft"]), inArray(t.jobs.status, ["queued", "running"]), sql`${t.jobs.payload}->>'projectId' = ${projectId}`, sql`${t.jobs.runAfter} <= now() + interval '5 seconds'`)).orderBy(desc(t.jobs.createdAt)).limit(1),
  ]);
  const top = new Map(scores.map((s) => [s.id, s.top]));
  const open = new Map(comments.map((c) => [c.id, c.n]));
  const { project } = row;
  return {
    project: { id: project.id, title: project.title, prospect: project.prospect, rfpId: project.rfpId, strategyName: strategyLabel(row.strategyName, project.customStrategy), dueDate: project.dueDate, status: project.status },
    questions: questions.map(({ q, ...a }) => ({
      id: q.id, number: q.questionNumber, text: truncate(q.questionText, 160), sectionPath: q.sectionPath, status: q.status, assigneeId: q.assigneeId, matchState: q.matchState,
      topScore: top.get(q.id) ?? null, noStrongMatch: q.noStrongMatch, verifyCount: a.verifyMarkers?.length ?? 0, overLimit: a.limitStatus?.over ? a.limitStatus.messages.join(", ") : null,
      answered: (a.wordCount ?? 0) > 0, openComments: open.get(q.id) ?? 0,
    })),
    users,
    strategies: strategies.filter((s) => s.name !== "Custom").map((s) => s.name),
    bankIsEmpty: bank.length === 0,
    activeJobId: jobs[0]?.id ?? null,
  };
}

const asDraftMatch = (m: MatchDTO): DraftMatch => ({
  rank: m.rank, pairId: m.pair.id, scorePct: m.scorePct, band: m.band, questionText: m.pair.questionText, blocks: m.pair.answerBlocks, markdown: m.pair.answerMarkdown, sourceTitle: m.pair.sourceTitle, strategyName: m.pair.strategyName,
  relation: "firm_wide", asOfDate: m.pair.asOfDate, freshness: m.pair.freshness, approved: m.pair.complianceStatus === "Approved", gaps: m.gaps, rationale: m.rationale,
});

/** Loads a question and proves it belongs to the project in the URL. */
export async function requireQuestion(projectId: string, questionId: string) {
  const [q] = await (await getDb()).select().from(t.rfpQuestions).where(and(eq(t.rfpQuestions.id, questionId), eq(t.rfpQuestions.projectId, projectId)));
  if (!q) throw notFound("Question");
  return q;
}

export async function getQuestionDetail(projectId: string, questionId: string): Promise<QuestionDetail> {
  const db = await getDb();
  const q = await requireQuestion(projectId, questionId);
  const [[answer], matches, comments, events, settings, [project]] = await Promise.all([
    db.select({ a: t.answers, by: t.users.name }).from(t.answers).leftJoin(t.users, eq(t.users.id, t.answers.updatedBy)).where(eq(t.answers.rfpQuestionId, q.id)),
    getMatches(q.id),
    listComments(q.id),
    db.select({ e: t.questionStatusEvents, by: t.users.name }).from(t.questionStatusEvents).leftJoin(t.users, eq(t.users.id, t.questionStatusEvents.userId)).where(eq(t.questionStatusEvents.rfpQuestionId, q.id)).orderBy(desc(t.questionStatusEvents.createdAt)).limit(30),
    getSettings(),
    db.select({ prospect: t.rfpProjects.prospect }).from(t.rfpProjects).where(eq(t.rfpProjects.id, projectId)),
  ]);
  const versions = answer ? await db.select({ v: t.answerVersions, by: t.users.name }).from(t.answerVersions).leftJoin(t.users, eq(t.users.id, t.answerVersions.createdBy)).where(eq(t.answerVersions.answerId, answer.a.id)).orderBy(desc(t.answerVersions.version)) : [];
  // Fact verification can change after a draft was written, so it is checked again here.
  const factIds = answer?.a.sourcesUsed.flatMap((s) => (s.kind === "fact" ? [s.factId] : [])) ?? [];
  const facts = new Map((factIds.length ? await db.select().from(t.firmFacts).where(inArray(t.firmFacts.id, factIds)) : []).map((f) => [f.id, f]));
  return {
    id: q.id, number: q.questionNumber, text: q.questionText, sectionPath: q.sectionPath, subQuestions: q.subQuestions, instructions: q.instructions, limits: q.limits, responseType: q.responseType, templateBlocks: q.templateBlocks,
    status: q.status, assigneeId: q.assigneeId, noStrongMatch: q.noStrongMatch, matchState: q.matchState,
    answer: answer ? {
      blocks: answer.a.contentBlocks, version: answer.a.version, origin: answer.a.origin, reviewerNotes: answer.a.reviewerNotes, updatedBy: answer.by, updatedAt: answer.a.updatedAt.toISOString(),
      sourcesUsed: answer.a.sourcesUsed.map((s) => { const f = s.kind === "fact" ? facts.get(s.factId) : undefined; return s.kind === "fact" ? { ...s, verified: !!f && factVerification(f, settings.stalenessDays).verified } : s; }),
    } : null,
    matches: matches.map((m) => {
      const { blocks, notes } = applyGuardrails(m.pair.answerBlocks, {
        matches: [asDraftMatch(m)],
        facts: [], questionText: q.questionText, prospect: project?.prospect ?? "", clientNames: m.pair.prospect ? [m.pair.prospect] : [],
      });
      return { ...m, insertBlocks: blocks, guardNotes: notes };
    }),
    comments,
    versions: versions.map(({ v, by }) => ({ version: v.version, origin: v.origin, label: v.label, createdBy: by, createdAt: v.createdAt.toISOString() })),
    events: events.map(({ e, by }) => ({ from: e.fromStatus, to: e.toStatus, reason: e.reason, by, at: e.createdAt.toISOString() })),
  };
}

export async function setStatus(user: CurrentUser, projectId: string, questionId: string, to: "Drafted" | "Needs SME" | "Approved", answerVersion: number): Promise<{ status: QuestionStatus }> {
  if (to === "Approved" && !can(user.role, "answer.approve")) throw new AppError("forbidden", "Only a Reviewer, Compliance or an Admin can approve answers.");
  await requireQuestion(projectId, questionId);
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [q] = await tx.select().from(t.rfpQuestions).where(eq(t.rfpQuestions.id, questionId)).for("update");
    const [answer] = await tx.select().from(t.answers).where(eq(t.answers.rfpQuestionId, questionId));
    const empty = !answer || isEmpty(answer.contentBlocks);
    if (to !== "Needs SME" && empty) throw new AppError("bad_request", "Write an answer first.");
    // Approval applies to the text the reviewer was looking at, not to whatever was saved a moment later.
    if (to === "Approved" && answer!.version !== answerVersion) throw new AppError("conflict", "This answer changed since you opened it. Review the latest version before approving.");
    if (q!.status === to) return;
    await tx.update(t.rfpQuestions).set({ status: to }).where(eq(t.rfpQuestions.id, questionId));
    await tx.insert(t.questionStatusEvents).values({ rfpQuestionId: questionId, fromStatus: q!.status, toStatus: to, userId: user.id });
    await tx.update(t.rfpProjects).set({ updatedAt: new Date() }).where(eq(t.rfpProjects.id, projectId));
  });
  await audit(user.id, `answer.${to === "Approved" ? "approved" : "status_changed"}`, "rfp_question", questionId, { to, projectId });
  return { status: to };
}

export async function setAssignee(user: CurrentUser, projectId: string, questionId: string, assigneeId: string | null): Promise<void> {
  await requireQuestion(projectId, questionId);
  const db = await getDb();
  if (assigneeId) {
    const [assignee] = await db.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.id, assigneeId), eq(t.users.status, "active")));
    if (!assignee) throw notFound("Person");
  }
  await db.update(t.rfpQuestions).set({ assigneeId }).where(eq(t.rfpQuestions.id, questionId));
  await audit(user.id, "question.assigned", "rfp_question", questionId, { assigneeId, projectId });
}

async function findVersion(questionId: string, version: number) {
  const [row] = await (await getDb()).select({ v: t.answerVersions }).from(t.answerVersions).innerJoin(t.answers, eq(t.answers.id, t.answerVersions.answerId)).where(and(eq(t.answers.rfpQuestionId, questionId), eq(t.answerVersions.version, version)));
  if (!row) throw notFound("Version");
  return row.v;
}
export async function getVersion(projectId: string, questionId: string, version: number): Promise<{ version: number; blocks: Block[] }> {
  await requireQuestion(projectId, questionId);
  const v = await findVersion(questionId, version);
  return { version: v.version, blocks: v.contentBlocks };
}
/** Restoring adds a new version, so nothing in the history is lost. */
export async function restoreVersion(user: CurrentUser, projectId: string, questionId: string, version: number, expectedVersion: number) {
  await requireQuestion(projectId, questionId);
  const v = await findVersion(questionId, version);
  return saveAnswer({ questionId, blocks: v.contentBlocks, origin: v.origin, userId: user.id, sourcesUsed: v.sourcesUsed, reviewerNotes: v.reviewerNotes, label: `Restored version ${version}`, expectedVersion });
}
