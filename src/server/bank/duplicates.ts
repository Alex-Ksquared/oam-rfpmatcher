import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { normalizeText } from "@/lib/text";
import { freshnessOf } from "@/lib/staleness";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { getDb, queryRows, sql, t, type Db } from "@/server/db";
import { AppError } from "@/server/errors";
import { getSettings, strategyLabel } from "@/server/settings";
import { lock, snapshotOf } from "./service";

const STOP = new Set("a an and are as at be by do does for from has have how in is it its of on or please provide describe that the their this to what which with your you firm firm's".split(" "));
const tokens = (s: string) => new Set(normalizeText(s).split(" ").map((w) => w.replace(/'s$|s$/, "")).filter((w) => w.length > 1 && !STOP.has(w)));
export function questionOverlap(a: string, b: string): number {
  const x = tokens(a), y = tokens(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / (x.size + y.size - shared);
}
export type DuplicateRule = { cosine: number; overlap: number };
export const DEFAULT_RULE: DuplicateRule = { cosine: 0.9, overlap: 0.6 };

/** Same wording always counts. Otherwise the pair must be close in meaning and share most of its wording. */
export const isNearDuplicate = (a: string, b: string, cosine: number, rule = DEFAULT_RULE): boolean =>
  normalizeText(a) === normalizeText(b) || questionOverlap(a, b) >= rule.overlap || (cosine >= rule.cosine && questionOverlap(a, b) >= 0.35);

export async function findDuplicates() {
  const db = await getDb();
  const { stalenessDays } = await getSettings();
  const rows = await db.select({
    id: t.qaPairs.id, questionText: t.qaPairs.questionText, answerBlocks: t.qaPairs.answerBlocks, asOfDate: t.qaPairs.asOfDate, complianceStatus: t.qaPairs.complianceStatus, stalenessReasons: t.qaPairs.stalenessReasons, version: t.qaPairs.version,
    category: t.qaPairs.category, strategyName: t.strategies.name, customStrategy: t.qaPairs.customStrategy, sourceTitle: t.sourceDocuments.title,
  }).from(t.qaPairs).leftJoin(t.strategies, eq(t.strategies.id, t.qaPairs.strategyId)).leftJoin(t.sourceDocuments, eq(t.sourceDocuments.id, t.qaPairs.sourceDocumentId))
    .where(sql`${t.qaPairs.complianceStatus} <> 'Archived' and ${t.qaPairs.canonicalPairId} is null`).orderBy(asc(t.qaPairs.createdAt));
  const byId = new Map(rows.map((r) => [r.id, r]));

  const parent = new Map(rows.map((r) => [r.id, r.id]));
  const root = (id: string): string => { let r = id; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(id, r); return r; };
  const join = (a: string, b: string) => { const x = root(a), y = root(b); if (x !== y) parent.set(y, x); };
  const wording = new Map<string, string>();
  for (const r of rows) { const key = normalizeText(r.questionText); const first = wording.get(key); if (first) join(first, r.id); else wording.set(key, r.id); }
  // Only close neighbours are compared, so this stays fast on a large bank.
  const neighbours = await queryRows<{ a: string; b: string; cosine: number }>(db, sql`
    select q.id as a, n.id as b, 1 - n.distance as cosine from qa_pairs q
    cross join lateral (select o.id, o.embedding <=> q.embedding as distance from qa_pairs o where o.id <> q.id and o.embedding is not null and o.embedding_model = q.embedding_model and o.compliance_status <> 'Archived' order by o.embedding <=> q.embedding limit 8) n
    where q.embedding is not null and q.compliance_status <> 'Archived' and q.canonical_pair_id is null`);
  for (const { a, b, cosine } of neighbours) {
    const x = byId.get(a), y = byId.get(b);
    if (x && y && isNearDuplicate(x.questionText, y.questionText, Number(cosine))) join(a, b);
  }
  const groups = new Map<string, typeof rows>();
  for (const r of rows) { const k = root(r.id); groups.set(k, [...(groups.get(k) ?? []), r]); }
  return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length).map((g) => {
    const pairs = g.map(({ strategyName, customStrategy, ...r }) => ({ ...r, strategy: strategyLabel(strategyName, customStrategy), freshness: freshnessOf(r.asOfDate, r.stalenessReasons, stalenessDays) }));
    // Suggest the approved answer with the latest figures.
    const suggested = [...pairs].sort((a, b) => Number(b.complianceStatus === "Approved") - Number(a.complianceStatus === "Approved") || (b.asOfDate ?? "").localeCompare(a.asOfDate ?? ""))[0]!.id;
    return { id: g[0]!.id, identical: new Set(g.map((r) => normalizeText(r.questionText))).size === 1, suggested, pairs };
  });
}
export type DuplicateGroup = Awaited<ReturnType<typeof findDuplicates>>[number];

/**
 * Keeps one pair and archives the rest, each pointing at the pair that replaced it.
 * With `keepAsVersions`, their answers also join the kept pair's history, where any of them can be restored.
 */
export async function mergePairs(input: { canonicalId: string; otherIds: string[]; keepAsVersions: boolean }, user: CurrentUser): Promise<{ version: number }> {
  const others = [...new Set(input.otherIds)].filter((id) => id !== input.canonicalId);
  if (!others.length) throw new AppError("bad_request", "Choose at least one other pair to merge.");
  const db = await getDb();
  const version = await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    const canonical = await lock(tx, input.canonicalId);
    if (canonical.complianceStatus === "Archived") throw new AppError("bad_request", "An archived pair can't be the one you keep.");
    const sources = new Map((await tx.select({ id: t.sourceDocuments.id, title: t.sourceDocuments.title }).from(t.sourceDocuments)).map((s) => [s.id, s.title]));
    let version = canonical.version;
    for (const id of others) {
      const other = await lock(tx, id);
      if (other.canonicalPairId) throw new AppError("conflict", "One of these pairs was already merged. Reload the page.");
      if (input.keepAsVersions) {
        version++;
        await tx.insert(t.qaPairVersions).values({ pairId: canonical.id, version, snapshot: { ...snapshotOf(other), mergedFrom: other.id }, editedBy: user.id, changeNote: `Merged from “${sources.get(other.sourceDocumentId ?? "") ?? "another pair"}”` });
      }
      const archived = other.version + 1;
      await tx.update(t.qaPairs).set({ complianceStatus: "Archived", canonicalPairId: canonical.id, version: archived, updatedAt: new Date() }).where(eq(t.qaPairs.id, other.id));
      await tx.insert(t.qaPairVersions).values({ pairId: other.id, version: archived, snapshot: { ...snapshotOf(other), complianceStatus: "Archived" }, editedBy: user.id, changeNote: "Archived in favor of a merged pair" });
    }
    // Pairs merged into one of these earlier now follow it to the new canonical pair.
    await tx.update(t.qaPairs).set({ canonicalPairId: canonical.id }).where(inArray(t.qaPairs.canonicalPairId, others));
    if (input.keepAsVersions) {
      version++;
      await tx.insert(t.qaPairVersions).values({ pairId: canonical.id, version, snapshot: snapshotOf(canonical), editedBy: user.id, changeNote: "Kept as the canonical answer" });
      await tx.update(t.qaPairs).set({ version, updatedAt: new Date() }).where(eq(t.qaPairs.id, canonical.id));
    }
    return version;
  });
  await audit(user.id, "bank.merged", "qa_pair", input.canonicalId, { merged: others });
  return { version };
}
