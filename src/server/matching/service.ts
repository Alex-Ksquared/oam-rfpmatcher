import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { freshnessOf } from "@/lib/staleness";
import type { MatchDTO } from "@/lib/types";
import { getDb, t } from "@/server/db";
import { getSettings, strategyLabel } from "@/server/settings";

export async function getMatchesFor(questionIds: string[]): Promise<Map<string, MatchDTO[]>> {
  const out = new Map<string, MatchDTO[]>(questionIds.map((id) => [id, []]));
  if (!questionIds.length) return out;
  const db = await getDb();
  const { stalenessDays } = await getSettings();
  const rows = await db
    .select({ m: t.matches, pair: t.qaPairs, sourceTitle: t.sourceDocuments.title, prospect: t.sourceDocuments.prospect, strategy: t.strategies.name })
    .from(t.matches)
    .innerJoin(t.qaPairs, eq(t.qaPairs.id, t.matches.qaPairId))
    .leftJoin(t.sourceDocuments, eq(t.sourceDocuments.id, t.qaPairs.sourceDocumentId))
    .leftJoin(t.strategies, eq(t.strategies.id, t.qaPairs.strategyId))
    .where(inArray(t.matches.rfpQuestionId, questionIds))
    .orderBy(asc(t.matches.rank));
  for (const { m, pair, sourceTitle, prospect, strategy } of rows) {
    out.get(m.rfpQuestionId)!.push({
      id: m.id, rank: m.rank, scorePct: m.scorePct, band: m.band, rationale: m.rationale, gaps: m.gaps, preliminary: m.preliminary,
      pair: {
        id: pair.id, questionNumber: pair.questionNumber, questionText: pair.questionText, answerBlocks: pair.answerBlocks, answerMarkdown: pair.answerMarkdown, sectionPath: pair.sectionPath,
        sourceTitle: sourceTitle ?? "Added by hand", prospect, strategyName: strategyLabel(strategy, pair.customStrategy), category: pair.category, asOfDate: pair.asOfDate,
        complianceStatus: pair.complianceStatus, freshness: freshnessOf(pair.asOfDate, pair.stalenessReasons, stalenessDays), stalenessReasons: pair.stalenessReasons,
      },
    });
  }
  return out;
}

/** Up to three ranked matches for one question, best first. */
export const getMatches = async (questionId: string): Promise<MatchDTO[]> => (await getMatchesFor([questionId])).get(questionId) ?? [];
