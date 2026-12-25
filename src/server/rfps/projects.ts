import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { detectLimits } from "@/lib/limits";
import type { ExtractedQuestion, ExtractionResult, Limits, ProjectStatus, QuestionStatus, ResponseType, SubQuestion } from "@/lib/types";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { enqueue } from "@/server/jobs";
import { strategyLabel } from "@/server/settings";

export type ProjectListItem = {
  id: string; title: string; prospect: string; rfpId: string | null; strategyName: string; dueDate: string | null; status: ProjectStatus;
  ownerName: string | null; total: number; approved: number; drafted: number; needsSme: number; updatedAt: Date;
};

export async function listProjects(options: { includeArchived?: boolean } = {}): Promise<ProjectListItem[]> {
  const db = await getDb();
  const count = (status: QuestionStatus) => sql<number>`count(${t.rfpQuestions.id}) filter (where ${t.rfpQuestions.status} = ${status})`.mapWith(Number);
  const rows = await db
    .select({
      id: t.rfpProjects.id, title: t.rfpProjects.title, prospect: t.rfpProjects.prospect, rfpId: t.rfpProjects.rfpId, dueDate: t.rfpProjects.dueDate, status: t.rfpProjects.status,
      strategy: t.strategies.name, custom: t.rfpProjects.customStrategy, ownerName: t.users.name, updatedAt: t.rfpProjects.updatedAt,
      total: sql<number>`count(${t.rfpQuestions.id})`.mapWith(Number), approved: count("Approved"), drafted: count("Drafted"), needsSme: count("Needs SME"),
    })
    .from(t.rfpProjects)
    .leftJoin(t.strategies, eq(t.strategies.id, t.rfpProjects.strategyId))
    .leftJoin(t.users, eq(t.users.id, t.rfpProjects.ownerId))
    .leftJoin(t.rfpQuestions, eq(t.rfpQuestions.projectId, t.rfpProjects.id))
    .groupBy(t.rfpProjects.id, t.strategies.name, t.users.name)
    .orderBy(sql`${t.rfpProjects.dueDate} asc nulls last`, desc(t.rfpProjects.updatedAt));
  return rows.filter((r) => options.includeArchived || r.status !== "archived").map(({ strategy, custom, ...r }) => ({ ...r, strategyName: strategyLabel(strategy, custom) }));
}

export async function getProject(id: string) {
  const db = await getDb();
  const [row] = await db
    .select({ project: t.rfpProjects, strategyName: t.strategies.name, isFirmWide: t.strategies.isFirmWide, document: { id: t.sourceDocuments.id, filename: t.sourceDocuments.filename, mime: t.sourceDocuments.mime, parseStatus: t.sourceDocuments.parseStatus, parseError: t.sourceDocuments.parseError, warnings: t.sourceDocuments.warnings, consultant: t.sourceDocuments.consultant } })
    .from(t.rfpProjects)
    .innerJoin(t.sourceDocuments, eq(t.sourceDocuments.id, t.rfpProjects.sourceDocumentId))
    .leftJoin(t.strategies, eq(t.strategies.id, t.rfpProjects.strategyId))
    .where(eq(t.rfpProjects.id, id));
  if (!row) throw notFound("RFP");
  return { ...row.project, strategyName: strategyLabel(row.strategyName, row.project.customStrategy), document: row.document };
}
export type Project = Awaited<ReturnType<typeof getProject>>;

export type CreateProjectInput = {
  documentId: string; title?: string; prospect?: string; rfpId?: string | null; strategyId?: string | null; customStrategy?: string | null;
  dueDate?: string | null; submissionContact?: string | null; ownerId: string | null;
};

/** Creates the project for an uploaded RFP. Blank fields are filled from the cover page once extraction finishes. */
export async function createProject(input: CreateProjectInput): Promise<{ id: string }> {
  const db = await getDb();
  const [doc] = await db.select().from(t.sourceDocuments).where(eq(t.sourceDocuments.id, input.documentId));
  if (!doc) throw notFound("Document");
  if (doc.kind !== "new_rfp") throw new AppError("bad_request", "This document was uploaded to the Q&A bank, not as a new RFP.");
  const [existing] = await db.select({ id: t.rfpProjects.id }).from(t.rfpProjects).where(eq(t.rfpProjects.sourceDocumentId, doc.id));
  if (existing) return existing;
  const [project] = await db.insert(t.rfpProjects).values({
    sourceDocumentId: doc.id,
    title: input.title?.trim() || doc.title,
    prospect: input.prospect?.trim() || doc.prospect || "",
    rfpId: input.rfpId?.trim() || doc.rfpId,
    strategyId: input.strategyId ?? doc.strategyId,
    customStrategy: input.customStrategy?.trim() || doc.customStrategy,
    dueDate: input.dueDate || doc.dueDate,
    submissionContact: input.submissionContact?.trim() || doc.contact,
    ownerId: input.ownerId,
  }).returning({ id: t.rfpProjects.id });
  await audit(input.ownerId, "rfp.created", "rfp_project", project!.id);
  return project!;
}

/** Called by the ingest job. Replaces the project's questions and opens extraction review. */
export async function saveExtractedQuestions(documentId: string, result: ExtractionResult): Promise<{ projectId: string; count: number }> {
  const db = await getDb();
  let [project] = await db.select().from(t.rfpProjects).where(eq(t.rfpProjects.sourceDocumentId, documentId));
  if (!project) {
    const created = await createProject({ documentId, ownerId: null });
    [project] = await db.select().from(t.rfpProjects).where(eq(t.rfpProjects.id, created.id));
  }
  const id = project!.id;
  if (project!.status !== "extracting" && project!.status !== "extraction_failed" && project!.status !== "review") throw new AppError("conflict", "This RFP is already past extraction review.");
  const { cover } = result;
  const [doc] = await db.select().from(t.sourceDocuments).where(eq(t.sourceDocuments.id, documentId));
  let strategyId = project!.strategyId;
  if (!strategyId && cover.strategyName) {
    const [match] = await db.select({ id: t.strategies.id }).from(t.strategies).where(sql`lower(${t.strategies.name}) = lower(${cover.strategyName})`);
    strategyId = match?.id ?? null;
  }
  // A title that is only the file name is a stand-in, so the cover page wins.
  const standIn = !project!.title || project!.title === doc?.filename || project!.title === doc?.filename.replace(/\.[^.]+$/, "");
  await db.transaction(async (tx) => {
    await tx.delete(t.rfpQuestions).where(eq(t.rfpQuestions.projectId, id));
    for (let i = 0; i < result.questions.length; i += 100) {
      await tx.insert(t.rfpQuestions).values(result.questions.slice(i, i + 100).map((q, j) => toRow(id, i + j, q)));
    }
    await tx.update(t.rfpProjects).set({
      title: standIn && cover.title ? cover.title : project!.title,
      prospect: project!.prospect || cover.prospect || cover.consultant || "",
      rfpId: project!.rfpId || cover.rfpId || null,
      dueDate: project!.dueDate || cover.dueDate || null,
      submissionContact: project!.submissionContact || cover.contact || null,
      strategyId, status: "review", updatedAt: new Date(),
    }).where(eq(t.rfpProjects.id, id));
  });
  return { projectId: id, count: result.questions.length };
}

/** Called by the ingest job when it gives up on a new RFP. */
export async function markExtractionFailed(documentId: string): Promise<void> {
  await (await getDb()).update(t.rfpProjects).set({ status: "extraction_failed" }).where(and(eq(t.rfpProjects.sourceDocumentId, documentId), eq(t.rfpProjects.status, "extracting")));
}

const toRow = (projectId: string, orderIndex: number, q: ExtractedQuestion): typeof t.rfpQuestions.$inferInsert => ({
  projectId, orderIndex, sectionPath: q.sectionPath, questionNumber: q.questionNumber, questionText: q.questionText, subQuestions: q.subQuestions, instructions: q.instructions,
  limits: q.limits, responseType: q.responseType, templateBlocks: q.templateBlocks, category: q.category, confidence: q.confidence, flags: q.flags,
});

export async function listQuestions(projectId: string) {
  return (await getDb()).select().from(t.rfpQuestions).where(eq(t.rfpQuestions.projectId, projectId)).orderBy(asc(t.rfpQuestions.orderIndex));
}
export type RfpQuestion = Awaited<ReturnType<typeof listQuestions>>[number];

export async function getQuestion(projectId: string, questionId: string): Promise<RfpQuestion> {
  const [q] = await (await getDb()).select().from(t.rfpQuestions).where(and(eq(t.rfpQuestions.id, questionId), eq(t.rfpQuestions.projectId, projectId)));
  if (!q) throw notFound("Question");
  return q;
}

async function assertStructureEditable(projectId: string) {
  const project = await getProject(projectId);
  if (project.status !== "review") throw new AppError("conflict", "Questions can be split, merged, added or removed only during extraction review.");
  return project;
}

export type QuestionPatch = Partial<{ sectionPath: string[]; questionNumber: string; questionText: string; subQuestions: SubQuestion[]; instructions: string | null; limits: Limits; responseType: ResponseType; category: string; reviewed: boolean }>;
export async function updateQuestion(projectId: string, questionId: string, patch: QuestionPatch, userId: string): Promise<RfpQuestion> {
  const current = await getQuestion(projectId, questionId);
  const { reviewed, ...fields } = patch;
  // A person has now checked this question, so extraction doubts no longer apply.
  const [row] = await (await getDb()).update(t.rfpQuestions).set({ ...fields, ...(reviewed !== false && { confidence: 1, flags: [] }) }).where(eq(t.rfpQuestions.id, current.id)).returning();
  await audit(userId, "rfp.question_corrected", "rfp_question", questionId, { fields: Object.keys(fields) });
  return row!;
}

export async function addQuestion(projectId: string, afterId: string | null, values: { sectionPath: string[]; questionNumber: string; questionText: string }): Promise<RfpQuestion> {
  await assertStructureEditable(projectId);
  const db = await getDb();
  return db.transaction(async (tx) => {
    const after = afterId ? (await tx.select().from(t.rfpQuestions).where(and(eq(t.rfpQuestions.id, afterId), eq(t.rfpQuestions.projectId, projectId))))[0] : null;
    if (afterId && !after) throw notFound("Question");
    const orderIndex = after ? after.orderIndex + 1 : 0;
    await tx.update(t.rfpQuestions).set({ orderIndex: sql`${t.rfpQuestions.orderIndex} + 1` }).where(and(eq(t.rfpQuestions.projectId, projectId), sql`${t.rfpQuestions.orderIndex} >= ${orderIndex}`));
    const [row] = await tx.insert(t.rfpQuestions).values({ projectId, orderIndex, ...values, limits: detectLimits(values.questionText), category: after?.category ?? "Other", confidence: 1 }).returning();
    return row!;
  });
}

/** Splits at a character offset. The second half becomes the next question, with an empty number for the reviewer to fill in. */
export async function splitQuestion(projectId: string, questionId: string, at: number): Promise<void> {
  await assertStructureEditable(projectId);
  const q = await getQuestion(projectId, questionId);
  const head = q.questionText.slice(0, at).trim(), tail = q.questionText.slice(at).trim();
  if (!head || !tail) throw new AppError("bad_request", "Place the cursor inside the question text where it should split.");
  const number = /^(?:\(?[a-z0-9ivxlc]{1,5}[.)]|\d+(?:\.\d+)+|Q\d+[.:]?)\s+/i.exec(tail)?.[0] ?? "";
  await addQuestion(projectId, questionId, { sectionPath: q.sectionPath, questionNumber: number.trim().replace(/[.:]$/, ""), questionText: tail.slice(number.length) });
  await (await getDb()).update(t.rfpQuestions).set({ questionText: head, limits: detectLimits(`${head} ${q.instructions ?? ""}`) }).where(eq(t.rfpQuestions.id, q.id));
}

/** Appends the next question to this one, keeping both texts in order. */
export async function mergeWithNext(projectId: string, questionId: string): Promise<void> {
  await assertStructureEditable(projectId);
  const all = await listQuestions(projectId);
  const i = all.findIndex((q) => q.id === questionId);
  const a = all[i], b = all[i + 1];
  if (!a || !b) throw new AppError("bad_request", "There is no following question to merge.");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(t.rfpQuestions).set({
      questionText: `${a.questionText}\n${[b.questionNumber, b.questionText].filter(Boolean).join(" ")}`,
      questionNumber: a.questionNumber || b.questionNumber, subQuestions: [...a.subQuestions, ...b.subQuestions],
      instructions: [a.instructions, b.instructions].filter(Boolean).join("\n") || null, limits: { ...b.limits, ...a.limits }, templateBlocks: [...a.templateBlocks, ...b.templateBlocks], confidence: 1, flags: [],
    }).where(eq(t.rfpQuestions.id, a.id));
    await tx.delete(t.rfpQuestions).where(eq(t.rfpQuestions.id, b.id));
  });
}

export async function deleteQuestion(projectId: string, questionId: string, userId: string): Promise<void> {
  await assertStructureEditable(projectId);
  await getQuestion(projectId, questionId);
  await (await getDb()).delete(t.rfpQuestions).where(eq(t.rfpQuestions.id, questionId));
  await audit(userId, "rfp.question_removed", "rfp_question", questionId);
}

/** Queues matching and opens the workbench. */
export async function startMatching(projectId: string, options: { questionIds?: string[]; draft?: boolean; userId: string | null }): Promise<string> {
  const project = await getProject(projectId);
  if (project.status === "extracting" || project.status === "extraction_failed") throw new AppError("conflict", "Extraction has to finish before matching can start.");
  const db = await getDb();
  const scope = and(eq(t.rfpQuestions.projectId, projectId), options.questionIds?.length ? inArray(t.rfpQuestions.id, options.questionIds) : undefined);
  const queued = await db.update(t.rfpQuestions).set({ matchState: "queued" }).where(scope).returning({ id: t.rfpQuestions.id });
  if (!queued.length) throw new AppError("bad_request", "There are no questions to match.");
  if (project.status === "review") await db.update(t.rfpProjects).set({ status: "active", updatedAt: new Date() }).where(eq(t.rfpProjects.id, projectId));
  return enqueue("match", { projectId, questionIds: options.questionIds, draft: options.draft }, { userId: options.userId });
}

export async function updateProject(id: string, patch: Partial<{ title: string; prospect: string; rfpId: string | null; strategyId: string | null; customStrategy: string | null; dueDate: string | null; submissionContact: string | null; ownerId: string | null; status: "active" | "submitted" | "archived" }>, userId: string) {
  const project = await getProject(id);
  if (patch.status && ["extracting", "extraction_failed", "review"].includes(project.status) && patch.status !== "archived") throw new AppError("conflict", "Finish extraction review first.");
  await (await getDb()).update(t.rfpProjects).set({ ...patch, updatedAt: new Date() }).where(eq(t.rfpProjects.id, id));
  await audit(userId, "rfp.updated", "rfp_project", id, { fields: Object.keys(patch) });
  return getProject(id);
}
