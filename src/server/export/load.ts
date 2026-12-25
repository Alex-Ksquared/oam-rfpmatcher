import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AnswerOrigin, Block, ComplianceStatus, ExportNarrative, Freshness, Limits, LimitStatus, QuestionStatus, ResponseType, SourceUsed, SubQuestion } from "@/lib/types";
import { limitStatus } from "@/lib/limits";
import { freshnessOf } from "@/lib/staleness";
import { findVerifyMarkers } from "@/lib/verify";
import { getDb, t } from "@/server/db";
import { notFound } from "@/server/errors";
import { getSettings, strategyLabel } from "@/server/settings";
import { resolveNarrative } from "./narrative";

export type LoadedMatch = { rank: number; scorePct: number; sourceTitle: string; asOfDate: string | null; preliminary: boolean };
export type LoadedAnswer = {
  blocks: Block[]; origin: AnswerOrigin; version: number; limitStatus: LimitStatus; verifyMarkers: string[]; sourcesUsed: SourceUsed[];
  reviewerNotes: string | null; updatedBy: string | null; updatedAt: Date;
};
export type LoadedQuestion = {
  id: string; orderIndex: number; sectionPath: string[]; number: string; text: string; subQuestions: SubQuestion[]; instructions: string | null; limits: Limits;
  responseType: ResponseType; templateBlocks: Block[]; status: QuestionStatus; assignee: string | null; noStrongMatch: boolean;
  answer: LoadedAnswer | null; matches: LoadedMatch[]; openComments: number;
};
export type LoadedFact = { id: string; key: string; label: string; value: string; unit: string | null; asOfDate: string | null; strategyName: string | null; isPlaceholder: boolean; approvedAt: Date | null };
export type LoadedPair = { freshness: Freshness; complianceStatus: ComplianceStatus };
export type ProjectBundle = {
  project: { id: string; title: string; prospect: string; rfpId: string | null; strategy: string; dueDate: string | null; submissionContact: string | null };
  questions: LoadedQuestion[];
  facts: LoadedFact[];
  /** Current state of every bank pair that a draft used. */
  pairs: Record<string, LoadedPair>;
  narrative: ExportNarrative;
  boilerplate: Record<string, Block[]>;
  settings: Awaited<ReturnType<typeof getSettings>>;
};

/** Everything the checklist and the export model need, read once so they cannot disagree. */
export async function loadBundle(projectId: string): Promise<ProjectBundle> {
  const db = await getDb();
  const [row] = await db.select({ project: t.rfpProjects, strategyName: t.strategies.name }).from(t.rfpProjects).leftJoin(t.strategies, eq(t.strategies.id, t.rfpProjects.strategyId)).where(eq(t.rfpProjects.id, projectId));
  if (!row) throw notFound("RFP");
  const { project } = row;
  const settings = await getSettings();
  const strategy = strategyLabel(row.strategyName, project.customStrategy);

  const questions = await db.select().from(t.rfpQuestions).where(eq(t.rfpQuestions.projectId, projectId)).orderBy(asc(t.rfpQuestions.orderIndex));
  const ids = questions.map((q) => q.id);
  const none = ids.length === 0;
  const answers = none ? [] : await db.select().from(t.answers).where(inArray(t.answers.rfpQuestionId, ids));
  const matches = none ? [] : await db
    .select({ questionId: t.matches.rfpQuestionId, rank: t.matches.rank, scorePct: t.matches.scorePct, preliminary: t.matches.preliminary, sourceTitle: t.sourceDocuments.title, asOfDate: t.qaPairs.asOfDate })
    .from(t.matches).innerJoin(t.qaPairs, eq(t.qaPairs.id, t.matches.qaPairId)).leftJoin(t.sourceDocuments, eq(t.sourceDocuments.id, t.qaPairs.sourceDocumentId))
    .where(inArray(t.matches.rfpQuestionId, ids)).orderBy(asc(t.matches.rank));
  const comments = none ? [] : await db.select({ questionId: t.comments.rfpQuestionId, n: sql<number>`count(*)::int` }).from(t.comments).where(and(inArray(t.comments.rfpQuestionId, ids), isNull(t.comments.resolvedAt))).groupBy(t.comments.rfpQuestionId);
  const users = new Map((await db.select({ id: t.users.id, name: t.users.name }).from(t.users)).map((u) => [u.id, u.name]));
  const facts = await db.select({ fact: t.firmFacts, strategyName: t.strategies.name }).from(t.firmFacts).leftJoin(t.strategies, eq(t.strategies.id, t.firmFacts.strategyId));
  const boilerplate = Object.fromEntries((await db.select().from(t.boilerplate)).map((b) => [b.key, b.blocks]));

  const pairIds = [...new Set(answers.flatMap((a) => a.sourcesUsed.flatMap((s) => (s.kind === "pair" ? [s.pairId] : []))))];
  const pairRows = pairIds.length ? await db.select({ id: t.qaPairs.id, asOfDate: t.qaPairs.asOfDate, reasons: t.qaPairs.stalenessReasons, status: t.qaPairs.complianceStatus }).from(t.qaPairs).where(inArray(t.qaPairs.id, pairIds)) : [];

  const answerBy = new Map(answers.map((a) => [a.rfpQuestionId, a]));
  const commentBy = new Map(comments.map((c) => [c.questionId, c.n]));
  return {
    project: { id: project.id, title: project.title, prospect: project.prospect, rfpId: project.rfpId, strategy, dueDate: project.dueDate, submissionContact: project.submissionContact },
    questions: questions.map((q) => {
      const a = answerBy.get(q.id);
      return {
        id: q.id, orderIndex: q.orderIndex, sectionPath: q.sectionPath, number: q.questionNumber, text: q.questionText, subQuestions: q.subQuestions, instructions: q.instructions, limits: q.limits,
        responseType: q.responseType, templateBlocks: q.templateBlocks, status: q.status, assignee: q.assigneeId ? (users.get(q.assigneeId) ?? null) : null, noStrongMatch: q.noStrongMatch,
        // Counts are recomputed because the limit or the text may have been corrected since the last save.
        answer: a ? {
          blocks: a.contentBlocks, origin: a.origin, version: a.version, limitStatus: limitStatus(a.contentBlocks, q.limits), verifyMarkers: findVerifyMarkers(a.contentBlocks), sourcesUsed: a.sourcesUsed,
          reviewerNotes: a.reviewerNotes, updatedBy: a.updatedBy ? (users.get(a.updatedBy) ?? null) : null, updatedAt: a.updatedAt,
        } : null,
        matches: matches.filter((m) => m.questionId === q.id).map((m) => ({ rank: m.rank, scorePct: m.scorePct, sourceTitle: m.sourceTitle ?? "Entered directly", asOfDate: m.asOfDate, preliminary: m.preliminary })),
        openComments: commentBy.get(q.id) ?? 0,
      };
    }),
    facts: facts.map(({ fact, strategyName }) => ({ id: fact.id, key: fact.key, label: fact.label, value: fact.value, unit: fact.unit, asOfDate: fact.asOfDate, strategyName, isPlaceholder: fact.isPlaceholder, approvedAt: fact.approvedAt })),
    pairs: Object.fromEntries(pairRows.map((r) => [r.id, { freshness: freshnessOf(r.asOfDate, r.reasons, settings.stalenessDays), complianceStatus: r.status }])),
    narrative: resolveNarrative(project.narrative, boilerplate, { title: project.title, prospect: project.prospect, strategy }),
    boilerplate,
    settings,
  };
}
