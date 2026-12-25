import "server-only";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { QuestionStatus } from "@/lib/types";
import { getDb, t } from "@/server/db";
import { runNow } from "@/server/jobs";
import { getMatches } from "@/server/matching/service";
import { createProject } from "@/server/rfps/projects";
import { storage } from "@/server/storage";
import { DEMO_USERS } from "./base";

const FILE = "sample-small-cap-growth-rfp.docx";
const MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Runs the sample RFP through the real pipeline once: extraction, matching and drafting. */
export async function seedSampleProject(): Promise<void> {
  const db = await getDb();
  const [existing] = await db.select({ id: t.sourceDocuments.id }).from(t.sourceDocuments).where(and(eq(t.sourceDocuments.isSample, true), eq(t.sourceDocuments.kind, "new_rfp")));
  const file = path.join(process.cwd(), "samples", "rfp", FILE);
  if (existing || !existsSync(file)) return;

  const users = await db.select().from(t.users);
  const userId = (role: string) => users.find((u) => u.email === DEMO_USERS.find((d) => d.role === role)?.email)?.id ?? null;
  const contributor = userId("contributor"), reviewer = userId("reviewer"), compliance = userId("compliance");
  const [strategy] = await db.select().from(t.strategies).where(eq(t.strategies.name, "Small-Cap Opportunities"));
  const bytes = await readFile(file);
  const documentId = randomUUID();
  const storageKey = `originals/${documentId}/${FILE}`;
  await storage().put(storageKey, bytes, MIME);
  await db.insert(t.sourceDocuments).values({ id: documentId, kind: "new_rfp", batchId: randomUUID(), docType: "rfp_response", filename: FILE, mime: MIME, byteSize: bytes.byteLength, storageKey, title: FILE.replace(/\.\w+$/, ""), strategyId: strategy?.id ?? null, isSample: true, uploadedBy: contributor });
  const { id: projectId } = await createProject({ documentId, strategyId: strategy?.id, ownerId: contributor });
  await runNow("ingest", { documentId }, contributor);
  await db.update(t.rfpProjects).set({ status: "active" }).where(eq(t.rfpProjects.id, projectId));
  await runNow("match", { projectId }, contributor);
  await runNow("draft", { projectId }, contributor);

  // A project partway through review: clean strong matches approved, gaps sent to an expert, a few not started.
  const rows = await db.select({ q: t.rfpQuestions, a: t.answers }).from(t.rfpQuestions).innerJoin(t.answers, eq(t.answers.rfpQuestionId, t.rfpQuestions.id)).where(and(eq(t.rfpQuestions.projectId, projectId), isNull(t.rfpQuestions.assigneeId))).orderBy(asc(t.rfpQuestions.orderIndex));
  const setStatus = async (questionId: string, toStatus: QuestionStatus, by: string | null, reason: string, assigneeId?: string | null) => {
    await db.update(t.rfpQuestions).set({ status: toStatus, ...(assigneeId && { assigneeId }) }).where(eq(t.rfpQuestions.id, questionId));
    await db.insert(t.questionStatusEvents).values({ rfpQuestionId: questionId, fromStatus: "Drafted", toStatus, userId: by, reason });
  };
  // Only what a careful reviewer would sign: a close, approved match for this strategy or the whole firm, with nothing left open.
  let approved = 0, sme = 0;
  for (const { q, a } of rows) {
    const signable = (await getMatches(q.id)).some((m) => m.scorePct >= 80 && m.pair.complianceStatus === "Approved" && !["Micro-Cap", "Global Opportunities"].includes(m.pair.strategyName));
    if (q.noStrongMatch && sme < 4) { await setStatus(q.id, "Needs SME", contributor, "No strong prior match", reviewer); sme++; }
    else if (!a.verifyMarkers.length && !a.limitStatus.over && signable && approved < 12) { await setStatus(q.id, "Approved", approved % 3 === 2 ? compliance : reviewer, "Reviewed"); approved++; }
  }
}
