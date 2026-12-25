import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";
import { PermanentJobError, type JobContext } from "@/server/jobs";
import type { JobPayloads } from "@/server/jobs/registry";
import { storage } from "@/server/storage";
import { getDocument } from "./documents";
import { extractDocument } from "./extract";
import { timeSensitiveReasons } from "./time-sensitive";

export async function run({ documentId }: JobPayloads["ingest"], ctx: JobContext): Promise<Record<string, unknown>> {
  const db = await getDb();
  const document = await getDocument(documentId);
  if (document.parseStatus === "committed") return { skipped: true };
  try {
    const bytes = await storage().get(document.storageKey);
    const result = await extractDocument(bytes, document.mime, document.filename, document.kind, { userId: ctx.userId, progress: ctx.progress });
    const { cover } = result;
    const [strategy] = cover.strategyName ? await db.select({ id: t.strategies.id }).from(t.strategies).where(sql`lower(${t.strategies.name}) = lower(${cover.strategyName})`) : [];
    const standIn = document.title === document.filename.replace(/\.[^.]+$/, "") || document.title === "Pasted text";
    const details = {
      title: standIn && cover.title ? cover.title.slice(0, 300) : document.title,
      prospect: document.prospect ?? cover.prospect ?? null, consultant: document.consultant ?? cover.consultant ?? null, rfpId: document.rfpId ?? cover.rfpId ?? null,
      strategyId: document.strategyId ?? strategy?.id ?? null, customStrategy: document.customStrategy ?? (document.strategyId || strategy ? null : (cover.strategyName ?? null)),
      asOfDate: document.asOfDate ?? cover.asOfDate ?? null, dueDate: document.dueDate ?? cover.dueDate ?? null, contact: document.contact ?? cover.contact ?? null,
      docType: document.docType === "rfp_response" ? (cover.docType ?? document.docType) : document.docType,
      blocks: result.blocks, warnings: result.warnings,
    };
    let projectId: string | undefined;
    if (document.kind === "bank") {
      const timeSensitive = await timeSensitiveReasons(result.questions, ctx.userId);
      await db.transaction(async (tx) => {
        await tx.delete(t.stagingPairs).where(and(eq(t.stagingPairs.sourceDocumentId, documentId), ne(t.stagingPairs.reviewState, "committed")));
        const rows = result.questions.map((q, i): typeof t.stagingPairs.$inferInsert => ({
          batchId: document.batchId!, sourceDocumentId: documentId, orderIndex: i, sectionPath: q.sectionPath, questionNumber: q.questionNumber,
          questionText: [q.questionText, ...q.subQuestions.map((s) => `${s.label} ${s.text}`)].join("\n"), answerBlocks: q.answerBlocks, limits: q.limits, responseType: q.responseType,
          metadata: { category: q.category, page: q.page, flags: q.flags, sourceRange: q.sourceRange, timeSensitive: timeSensitive[i] }, confidence: q.confidence,
        }));
        for (let i = 0; i < rows.length; i += 100) await tx.insert(t.stagingPairs).values(rows.slice(i, i + 100));
        await tx.update(t.sourceDocuments).set({ ...details, parseStatus: "parsed", parseError: null }).where(eq(t.sourceDocuments.id, documentId));
      });
    } else {
      await db.update(t.sourceDocuments).set({ ...details, parseStatus: "parsed", parseError: null }).where(eq(t.sourceDocuments.id, documentId));
      const { saveExtractedQuestions } = await import("@/server/rfps/projects");
      ({ projectId } = await saveExtractedQuestions(documentId, result));
    }
    await ctx.progress(1, `Found ${result.questions.length} questions`);
    return { documentId, batchId: document.batchId, questions: result.questions.length, ...(projectId && { projectId }) };
  } catch (error) {
    // Unreadable files fail the same way every time, so they are not retried.
    const permanent = error instanceof AppError;
    if (permanent || ctx.attempt >= 3) {
      await db.update(t.sourceDocuments).set({ parseStatus: "failed", parseError: permanent ? (error as Error).message : "This document could not be read. Try again, or paste the text instead." }).where(eq(t.sourceDocuments.id, documentId));
      if (document.kind === "new_rfp") { const { markExtractionFailed } = await import("@/server/rfps/projects"); await markExtractionFailed(documentId); }
    }
    throw permanent ? new PermanentJobError((error as Error).message) : error;
  }
}
