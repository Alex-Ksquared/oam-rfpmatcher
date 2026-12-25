import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { bandFor, STRONG_MATCH_FLOOR } from "@/lib/score";
import type { RerankFeatures } from "@/lib/types";
import { AiUnavailableError, aiMode } from "@/server/ai";
import { getDb, t } from "@/server/db";
import { enqueue, type JobContext } from "@/server/jobs";
import type { JobPayloads } from "@/server/jobs/registry";
import { getProject, listQuestions, type RfpQuestion } from "@/server/rfps/projects";
import { listStrategies, strategyLabel } from "@/server/settings";
import { getCalibration, type Calibration } from "./calibration";
import { isStrategySpecific } from "./concepts";
import { run as embedPairs } from "./embed-job";
import { embeddingProvider, EmbeddingUnavailableError, queryText } from "./embeddings";
import { rerankWithClaude } from "./rerank-claude";
import { rerankLocal, type RerankCandidate, type RerankOutput } from "./rerank-local";
import { hybridSearch, type SearchHit } from "./retrieval";
import { finalScore, isExact, rawScore } from "./scoring";

/** Below this a pair has nothing to do with the question, so the slot reads "No match found". */
const RELEVANCE_FLOOR = 40;
const MAX_RETRIES = 5;
const PARALLEL = 4;

export async function run(payload: JobPayloads["match"], ctx: JobContext): Promise<Record<string, unknown>> {
  const project = await getProject(payload.projectId);
  const all = await listQuestions(project.id);
  const questions = payload.questionIds?.length ? all.filter((q) => payload.questionIds!.includes(q.id)) : all;
  await ctx.progress(0.01, "Reading the Q&A bank");

  let vectors: number[][] | null = null;
  let embeddingOutage: EmbeddingUnavailableError | null = null;
  try {
    await embedPairs({}, { progress: async () => {} });
    vectors = await embeddingProvider().embed(questions.map(queryText), "query");
  } catch (error) {
    if (!(error instanceof EmbeddingUnavailableError)) throw error;
    embeddingOutage = error;
  }
  const calibration = await getCalibration();
  const strategies = await listStrategies();
  const relationOf = (strategyId: string | null, custom: string | null): RerankCandidate["relation"] => {
    if (strategyId && strategies.find((s) => s.id === strategyId)?.isFirmWide) return "firm_wide";
    return strategyId === project.strategyId && (custom ?? "") === (project.customStrategy ?? "") ? "same" : "different";
  };

  const preliminary: string[] = [];
  let retryable = embeddingOutage?.retryable ?? false;
  let done = 0, strong = 0;
  const pending = questions.map((q, i) => ({ q, vector: vectors?.[i] ?? null }));
  const work = async () => {
    for (let next = pending.shift(); next; next = pending.shift()) {
      const outcome = await matchQuestion(next.q, next.vector);
      if (outcome.preliminary) { preliminary.push(next.q.id); retryable ||= outcome.retryable; }
      if (outcome.strong) strong++;
      done++;
      await ctx.progress(0.03 + (0.97 * done) / questions.length, `Matched ${done} of ${questions.length} questions`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));

  const attempt = (payload.retry ?? 0) + 1;
  if (preliminary.length && retryable && attempt <= MAX_RETRIES) {
    await enqueue("match", { projectId: project.id, questionIds: preliminary, retry: attempt }, { userId: ctx.userId, delayMs: 60_000 * 2 ** (attempt - 1) });
  }
  if (payload.draft) await enqueue("draft", { projectId: project.id, questionIds: payload.questionIds }, { userId: ctx.userId });
  return { matched: questions.length, strong, preliminary: preliminary.length, scoringVersion: calibration.version };

  async function matchQuestion(q: RfpQuestion, vector: number[] | null) {
    const { hits } = await hybridSearch(queryText(q), { strategyId: project.strategyId, category: q.category, vector });
    const candidates = await loadCandidates(hits, relationOf);
    const question = { questionText: q.questionText, subQuestions: q.subQuestions, strategyName: project.strategyName };
    let ratings: RerankOutput[] | null = null, outage: AiUnavailableError | null = null;
    if (candidates.length) {
      if (aiMode() === "demo") ratings = rerankLocal(question, candidates);
      else {
        try { ratings = await rerankWithClaude(question, candidates, { userId: ctx.userId }); } catch (error) {
          if (!(error instanceof AiUnavailableError)) throw error;
          outage = error;
        }
      }
    }
    // Local ratings don't need embeddings, but the similarity term does, so the score is still provisional.
    const isPreliminary = candidates.length > 0 && (!ratings || !!embeddingOutage);
    const scored = rank(q, project.strategyName, candidates, hits, ratings, calibration);
    await store(q.id, scored, isPreliminary, calibration.version);
    return { preliminary: isPreliminary, retryable: outage?.retryable ?? false, strong: (scored[0]?.scorePct ?? 0) >= STRONG_MATCH_FLOOR };
  }
}

type Candidate = RerankCandidate & { approved: boolean; asOfDate: string | null };
async function loadCandidates(hits: SearchHit[], relationOf: (id: string | null, custom: string | null) => RerankCandidate["relation"]): Promise<Candidate[]> {
  if (!hits.length) return [];
  const rows = await (await getDb()).select({ pair: t.qaPairs, strategy: t.strategies.name }).from(t.qaPairs).leftJoin(t.strategies, eq(t.strategies.id, t.qaPairs.strategyId)).where(inArray(t.qaPairs.id, hits.map((h) => h.pairId)));
  const byId = new Map(rows.map((r) => [r.pair.id, r]));
  return hits.flatMap(({ pairId }) => {
    const row = byId.get(pairId);
    if (!row) return [];
    const { pair } = row;
    return [{ id: pair.id, questionText: pair.questionText, answerText: pair.answerMarkdown, strategyName: strategyLabel(row.strategy, pair.customStrategy), relation: relationOf(pair.strategyId, pair.customStrategy), approved: pair.complianceStatus === "Approved", asOfDate: pair.asOfDate }];
  });
}

type Scored = { pairId: string; hit: SearchHit; features: RerankFeatures | null; scorePct: number; rationale: string; gaps: string[]; raw: number; approved: boolean; asOfDate: string | null };

function rank(q: RfpQuestion, strategyName: string, candidates: Candidate[], hits: SearchHit[], ratings: RerankOutput[] | null, calibration: Calibration): Scored[] {
  const specific = isStrategySpecific([q.questionText, ...q.subQuestions.map((s) => s.text)].join(" "), [strategyName]);
  return candidates
    .flatMap((c): Scored[] => {
      const hit = hits.find((h) => h.pairId === c.id)!;
      // Lettered parts belong to the question, so a match that lacks them is not word for word.
      const exact = isExact(q.questionText, c.questionText) && q.subQuestions.every((s) => q.questionText.includes(s.text));
      const rules = { exact, strategyDiffers: c.relation === "different", strategySpecific: specific };
      if (!ratings) {
        const scorePct = exact ? finalScore({ raw: 1, ...rules }, []).scorePct : Math.round(100 * Math.min(0.79, hit.scores.similarity));
        return [{ pairId: c.id, hit, features: null, scorePct, raw: hit.scores.similarity, rationale: exact ? "The question text is identical. Coverage has not been checked yet." : "Ranked by text similarity only. Overlap and gaps have not been checked yet.", gaps: [], approved: c.approved, asOfDate: c.asOfDate }];
      }
      const r = ratings.find((x) => x.id === c.id);
      if (!r) return [];
      const raw = rawScore({ ...r, retrievalSimilarity: hit.scores.similarity });
      const { scorePct } = finalScore({ raw, ...rules }, calibration.points);
      return [{ pairId: c.id, hit, raw, scorePct, rationale: r.rationale, gaps: r.scopeGaps, approved: c.approved, asOfDate: c.asOfDate, features: { ...r, strategySpecific: specific, exact, raw } }];
    })
    .filter((s) => s.scorePct >= RELEVANCE_FLOOR)
    // Among equal scores, prefer approved answers, then the most recent one.
    .sort((a, b) => b.scorePct - a.scorePct || Number(b.approved) - Number(a.approved) || (b.asOfDate ?? "").localeCompare(a.asOfDate ?? "") || b.raw - a.raw)
    .slice(0, 3);
}

async function store(questionId: string, scored: Scored[], preliminary: boolean, version: string): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(t.matches).where(eq(t.matches.rfpQuestionId, questionId));
    if (scored.length) {
      await tx.insert(t.matches).values(scored.map((s, i) => ({
        rfpQuestionId: questionId, qaPairId: s.pairId, rank: i + 1, retrievalScores: s.hit.scores, rerankFeatures: s.features, scorePct: s.scorePct, band: bandFor(s.scorePct),
        rationale: s.rationale, gaps: s.gaps, preliminary, scoringVersion: preliminary ? "retrieval-only" : version,
      })));
    }
    await tx.update(t.rfpQuestions).set({ matchState: preliminary ? "preliminary" : "matched", noStrongMatch: (scored[0]?.scorePct ?? 0) < STRONG_MATCH_FLOOR }).where(and(eq(t.rfpQuestions.id, questionId)));
  });
}
