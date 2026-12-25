import "server-only";
import { and, desc, eq, like, ne } from "drizzle-orm";
import type { CalibrationPoint } from "@/lib/types";
import { aiMode } from "@/server/ai";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";
import { CALIBRATION_PAIRS, LABEL_TARGET } from "./calibration-pairs";
import { documentText, embeddingProvider, queryText } from "./embeddings";
import { rerankLocal, type RerankQuestion } from "./rerank-local";
import { rerankWithClaude } from "./rerank-claude";
import { crossValidate, fitIsotonic, rawScore } from "./scoring";

const REVISION = "1";
export type Calibration = { version: string; points: CalibrationPoint[] };
export type RerankerId = "local" | "claude";
export const currentReranker = (): RerankerId => (aiMode() === "claude" ? "claude" : "local");
const cache = new Map<RerankerId, Calibration>();

/** The active curve for a reranker. The local curve is fitted on first use; Claude borrows it until an admin refits. */
export async function getCalibration(reranker: RerankerId = currentReranker()): Promise<Calibration> {
  const hit = cache.get(reranker);
  if (hit) return hit;
  const db = await getDb();
  const [row] = await db.select().from(t.calibrations).where(and(eq(t.calibrations.active, true), like(t.calibrations.version, `${reranker}-%`))).orderBy(desc(t.calibrations.createdAt)).limit(1);
  const found = row ? { version: row.version, points: row.points } : reranker === "claude" ? await getCalibration("local") : await fit("local");
  if (row || reranker === "local") cache.set(reranker, found);
  return found;
}

/** Admin action. Refits the curve for the reranker in use and makes it active. With Claude this makes one call per labelled pair. */
export async function refitCalibration(userId: string | null = null): Promise<Calibration & { ece: number; sampleSize: number }> {
  return fit(currentReranker(), userId);
}

async function fit(reranker: RerankerId, userId: string | null = null) {
  const db = await getDb();
  const provider = embeddingProvider();
  const queries = await provider.embed(CALIBRATION_PAIRS.map((p) => queryText({ sectionPath: [], questionText: p.q })), "query");
  const docs = await provider.embed(CALIBRATION_PAIRS.map((p) => documentText({ sectionPath: [], questionText: p.old, answerMarkdown: p.answer })), "document");
  const samples: { raw: number; actual: number }[] = new Array(CALIBRATION_PAIRS.length);
  const score = async (i: number) => {
    const p = CALIBRATION_PAIRS[i]!;
    const question: RerankQuestion = { questionText: p.q, subQuestions: [], strategyName: "Small-Cap Opportunities" };
    const candidate = { id: "c1", questionText: p.old, answerText: p.answer, relation: p.relation!, strategyName: p.relation === "same" ? "Small-Cap Opportunities" : p.relation === "firm_wide" ? "Firm-Wide" : "Global Opportunities" };
    const [out] = reranker === "claude" ? await rerankWithClaude(question, [candidate], { purpose: "calibration", userId }) : rerankLocal(question, [candidate]);
    if (!out) throw new AppError("internal", "The reranker skipped a calibration pair. Try again.");
    const similarity = Math.max(0, queries[i]!.reduce((sum, x, j) => sum + x * docs[i]![j]!, 0));
    samples[i] = { raw: rawScore({ ...out, retrievalSimilarity: similarity }), actual: LABEL_TARGET[p.label] };
  };
  for (let i = 0; i < CALIBRATION_PAIRS.length; i += 6) await Promise.all(CALIBRATION_PAIRS.slice(i, i + 6).map((_, j) => score(i + j)));
  const points = fitIsotonic(samples);
  const { ece, buckets } = crossValidate(samples);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  const version = `${reranker}-r${REVISION}-${stamp}`;
  await db.transaction(async (tx) => {
    await tx.insert(t.calibrations).values({ version, points, ece, sampleSize: samples.length, report: { buckets, pairs: samples.length, method: "Isotonic regression, 5-fold cross-validated error", embedding: provider.id }, active: true })
      .onConflictDoUpdate({ target: t.calibrations.version, set: { points, ece, active: true } });
    await tx.update(t.calibrations).set({ active: false }).where(and(like(t.calibrations.version, `${reranker}-%`), ne(t.calibrations.version, version)));
  });
  cache.clear();
  return { version, points, ece, sampleSize: samples.length };
}
