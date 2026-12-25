import "server-only";
import { inArray } from "drizzle-orm";
import type { RetrievalScores } from "@/lib/types";
import { getDb, queryRows, sql, t } from "@/server/db";
import { words } from "./concepts";
import { embeddingProvider, EmbeddingUnavailableError } from "./embeddings";
import { boost, rrf } from "./fusion";

const POOL = 25;
const FUSED = 12;

export type SearchOptions = { limit?: number; strategyId?: string | null; category?: string | null; includeArchived?: boolean; /** Precomputed query vector. Null skips dense search. */ vector?: number[] | null };
export type SearchHit = { pairId: string; scores: RetrievalScores };
export type SearchResult = { hits: SearchHit[]; /** False when the embedding service was unavailable and only keywords were used. */ dense: boolean };

/** Dense + lexical search, fused with RRF. `limit` defaults to the 12 candidates sent to the reranker. */
export async function hybridSearch(query: string, options: SearchOptions = {}): Promise<SearchResult> {
  const db = await getDb();
  const limit = options.limit ?? FUSED;
  const pool = Math.max(POOL, limit);
  const provider = embeddingProvider();
  let vector = options.vector;
  if (vector === undefined) {
    try { vector = (await provider.embed([query], "query"))[0]!; } catch (error) {
      if (!(error instanceof EmbeddingUnavailableError)) throw error;
      vector = null;
    }
  }
  const eligible = sql`canonical_pair_id is null ${options.includeArchived ? sql`` : sql`and compliance_status <> 'Archived'`}`;
  const literal = vector ? `[${vector.join(",")}]` : null;
  const dense = literal
    ? await db.transaction(async (tx) => {
        await tx.execute(sql`set local hnsw.ef_search = 200`);
        return queryRows<{ id: string; cosine: number }>(tx, sql`
          select id, 1 - (embedding <=> ${literal}::vector) as cosine from qa_pairs
          where ${eligible} and embedding is not null and embedding_model = ${provider.id}
          order by embedding <=> ${literal}::vector limit ${pool}`);
      })
    : [];
  const terms = [...new Set(words(query).map((w) => w.replace(/[^a-z0-9]/g, "")).filter((w) => w.length > 1))].slice(0, 80).join(" | ");
  const lexical = terms
    ? await queryRows<{ id: string; rank: number }>(db, sql`
        select id, ts_rank_cd('{0.05, 0.2, 0.3, 1.0}', search_tsv, q, 1) as rank from qa_pairs, to_tsquery('english', ${terms}) q
        where ${eligible} and search_tsv @@ q order by rank desc, id limit ${pool}`)
    : [];
  const fused = rrf([dense.map((r) => r.id), lexical.map((r) => r.id)]);
  if (!fused.size) return { hits: [], dense: !!vector };
  const meta = await db.select({ id: t.qaPairs.id, strategyId: t.qaPairs.strategyId, category: t.qaPairs.category }).from(t.qaPairs).where(inArray(t.qaPairs.id, [...fused.keys()]));
  const firmWide = new Set((await db.select().from(t.strategies)).filter((s) => s.isFirmWide).map((s) => s.id));
  const cosines = new Map(dense.map((r, i) => [r.id, { value: Number(r.cosine), rank: i + 1 }]));
  const lex = new Map(lexical.map((r, i) => [r.id, { value: Number(r.rank), rank: i + 1 }]));
  const top = Number(lexical[0]?.rank ?? 0) || 1;
  const hits = meta.map(({ id, strategyId, category }): SearchHit => {
    const d = cosines.get(id), l = lex.get(id), score = fused.get(id)!;
    const relative = l ? l.value / top : 0;
    return {
      pairId: id,
      scores: {
        denseRank: d?.rank ?? null, lexicalRank: l?.rank ?? null, cosine: round(d?.value ?? 0), lexical: round(l?.value ?? 0), rrf: round(score),
        boosted: round(boost(score, { sameStrategy: !!options.strategyId && strategyId === options.strategyId, firmWide: !!strategyId && firmWide.has(strategyId), sameCategory: !!options.category && options.category !== "Other" && category === options.category })),
        // With no vector there is no absolute measure of closeness, so keyword-only similarity is held down.
        similarity: round(Math.min(1, Math.max(0, vector ? (d?.value ?? 0) : relative * 0.6))),
      },
    };
  });
  return { hits: hits.sort((a, b) => b.scores.boosted - a.scores.boosted || a.pairId.localeCompare(b.pairId)).slice(0, limit), dense: !!vector };
}
const round = (n: number) => Math.round(n * 1e6) / 1e6;
