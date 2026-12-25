import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { p } from "@/lib/blocks";
import { getDb, t } from "@/server/db";
import { runNow } from "@/server/jobs";
import { refitCalibration } from "@/server/matching/calibration";
import { hybridSearch } from "@/server/matching/retrieval";
import { getMatches } from "@/server/matching/service";
import { listStrategies } from "@/server/settings";

const outage = vi.hoisted(() => ({ on: false }));
vi.mock("@/server/matching/embeddings", async (load) => {
  const real = await load<typeof import("@/server/matching/embeddings")>();
  return { ...real, embeddingProvider: () => (outage.on ? { id: "down", dim: 1024, embed: async () => { throw new real.EmbeddingUnavailableError("The embedding service did not respond."); } } : real.embeddingProvider()) };
});

let projectId: string, questionId: string, strategyId: string;
const addPair = async (questionText: string, answer: string) => (await getDb()).insert(t.qaPairs).values({ questionText, answerMarkdown: answer, answerBlocks: [p(answer)], strategyId, complianceStatus: "Approved", asOfDate: new Date().toISOString().slice(0, 10) });

describe("matching job", () => {
  beforeAll(async () => {
    const db = await getDb();
    strategyId = (await listStrategies()).find((s) => s.name === "Small-Cap Opportunities")!.id;
    const [doc] = await db.insert(t.sourceDocuments).values({ kind: "new_rfp", filename: "rfp.docx", mime: "text/plain", storageKey: "none", title: "Test" }).returning();
    const [project] = await db.insert(t.rfpProjects).values({ sourceDocumentId: doc!.id, title: "Test", prospect: "Example Plan", strategyId, status: "active" }).returning();
    projectId = project!.id;
    const [question] = await db.insert(t.rfpQuestions).values({ projectId, orderIndex: 0, questionNumber: "1", questionText: "Describe your sell discipline.", category: "Investment Process & Research" }).returning();
    questionId = question!.id;
  });

  it("finishes with no matches when the bank is empty", async () => {
    await runNow("match", { projectId });
    expect(await getMatches(questionId)).toEqual([]);
    const [q] = await (await getDb()).select().from(t.rfpQuestions).where(eq(t.rfpQuestions.id, questionId));
    expect(q!.noStrongMatch).toBe(true);
  });
  it("shows fewer than three matches instead of padding with unrelated answers", async () => {
    await addPair("Describe your sell discipline.", "A position is sold when the thesis weakens.");
    await addPair("Describe insurance coverage carried by the firm.", "The Firm carries errors and omissions insurance.");
    await runNow("match", { projectId });
    const found = await getMatches(questionId);
    expect(found.map((m) => [m.rank, m.scorePct, m.preliminary])).toEqual([[1, 100, false]]);
  });
  it("ranks an identical question first in search", async () => {
    const { hits, dense } = await hybridSearch("Describe your sell discipline.");
    const [pair] = await (await getDb()).select().from(t.qaPairs).where(eq(t.qaPairs.id, hits[0]!.pairId));
    expect(dense).toBe(true);
    expect(pair!.questionText).toBe("Describe your sell discipline.");
  });
  it("marks scores preliminary and queues a retry while embeddings are down", async () => {
    outage.on = true;
    try { await runNow("match", { projectId }); } finally { outage.on = false; }
    expect((await getMatches(questionId))[0]).toMatchObject({ scorePct: 100, preliminary: true });
    const retries = await (await getDb()).select().from(t.jobs).where(and(eq(t.jobs.type, "match"), eq(t.jobs.status, "queued")));
    expect(retries.map((j) => j.payload)).toContainEqual({ projectId, questionIds: [questionId], retry: 1 });
  });
  it("refits calibration from the labelled pairs", async () => {
    const fit = await refitCalibration();
    expect(fit.sampleSize).toBeGreaterThanOrEqual(60);
    expect(fit.ece).toBeLessThan(0.05);
    expect(fit.points.every((x, i) => !i || x.calibrated >= fit.points[i - 1]!.calibrated)).toBe(true);
  });
});
