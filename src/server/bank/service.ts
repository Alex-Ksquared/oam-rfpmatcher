import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { blocksToMarkdown, blocksToText, isEmpty } from "@/lib/blocks";
import { can } from "@/lib/permissions";
import { detectTimeSensitive, freshnessOf } from "@/lib/staleness";
import { truncate } from "@/lib/text";
import { CATEGORIES, COMPLIANCE_STATUSES, FRESHNESS, type Block, type ComplianceStatus } from "@/lib/types";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { getDb, t, type Db } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { enqueue } from "@/server/jobs";
import { hybridSearch } from "@/server/matching/retrieval";
import { getSettings, strategyLabel } from "@/server/settings";
import { BlocksSchema, dateField } from "./schemas";

export const PAGE_SIZE = 25;
const optional = <S extends z.ZodType>(schema: S) => z.union([z.literal("").transform(() => undefined), schema]).optional().catch(undefined);
export const BankQuery = z.object({
  q: z.string().trim().max(500).optional().catch(undefined),
  strategy: optional(z.uuid()), category: optional(z.enum(CATEGORIES)), source: optional(z.uuid()), status: optional(z.enum(COMPLIANCE_STATUSES)), freshness: optional(z.enum(FRESHNESS)),
  owner: optional(z.union([z.uuid(), z.literal("none")])), from: optional(dateField), to: optional(dateField),
  sort: optional(z.enum(["recent", "oldest", "vintage", "question"])), page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type BankFilters = z.output<typeof BankQuery>;

const p = t.qaPairs;
const freshnessSql = (days: number) => sql<string>`case when jsonb_array_length(${p.stalenessReasons}) = 0 then 'Fresh' when ${p.asOfDate} is null then 'Stale' when current_date - ${p.asOfDate} > ${days} then 'Stale' when current_date - ${p.asOfDate} > ${days / 2} then 'Aging' else 'Fresh' end`;

function conditions(f: BankFilters, days: number): SQL[] {
  return [
    // Archived pairs, including merged ones, appear only when asked for.
    f.status ? eq(p.complianceStatus, f.status) : sql`${p.complianceStatus} <> 'Archived'`,
    f.strategy && eq(p.strategyId, f.strategy), f.category && eq(p.category, f.category), f.source && eq(p.sourceDocumentId, f.source),
    f.owner && (f.owner === "none" ? isNull(p.ownerId) : eq(p.ownerId, f.owner)), f.from && gte(p.asOfDate, f.from), f.to && lte(p.asOfDate, f.to),
    f.freshness && sql`${freshnessSql(days)} = ${f.freshness}`,
  ].filter((c): c is SQL => !!c);
}
const select = {
  id: p.id, questionNumber: p.questionNumber, questionText: p.questionText, answerMarkdown: p.answerMarkdown, category: p.category, asOfDate: p.asOfDate, complianceStatus: p.complianceStatus, stalenessReasons: p.stalenessReasons, version: p.version,
  strategyName: t.strategies.name, customStrategy: p.customStrategy, sourceTitle: t.sourceDocuments.title, sourceId: p.sourceDocumentId, ownerName: t.users.name, updatedAt: p.updatedAt,
};
const base = (db: Db) => db.select(select).from(p).leftJoin(t.strategies, eq(t.strategies.id, p.strategyId)).leftJoin(t.sourceDocuments, eq(t.sourceDocuments.id, p.sourceDocumentId)).leftJoin(t.users, eq(t.users.id, p.ownerId));

export async function listPairs(f: BankFilters) {
  const db = await getDb();
  const { stalenessDays } = await getSettings();
  const where = conditions(f, stalenessDays);
  const offset = (f.page - 1) * PAGE_SIZE;
  type Row = Awaited<ReturnType<typeof base>>[number];
  let rows: Row[], total: number, keywordOnly = false;
  if (f.q) {
    const { hits, dense } = await hybridSearch(f.q, { limit: 400, includeArchived: f.status === "Archived" });
    keywordOnly = !dense;
    // Nearest neighbours always exist, so drop the ones that share neither words nor meaning with the search.
    // Plain relevance order: the firm-wide and strategy boosts are for matching an RFP, not for browsing.
    const ids = hits.toSorted((a, b) => b.scores.rrf - a.scores.rrf || b.scores.cosine - a.scores.cosine).filter((h) => h.scores.lexicalRank !== null || h.scores.cosine >= 0.45).map((h) => h.pairId);
    const matching = ids.length ? await db.select({ id: p.id }).from(p).where(and(inArray(p.id, ids), ...where)) : [];
    const allowed = new Set(matching.map((m) => m.id));
    const ordered = ids.filter((id) => allowed.has(id));
    total = ordered.length;
    const page = ordered.slice(offset, offset + PAGE_SIZE);
    const found = new Map((page.length ? await base(db).where(inArray(p.id, page)) : []).map((r) => [r.id, r]));
    rows = page.flatMap((id) => found.get(id) ?? []);
  } else {
    const order = f.sort === "oldest" ? [asc(p.updatedAt)] : f.sort === "vintage" ? [sql`${p.asOfDate} desc nulls last`] : f.sort === "question" ? [asc(p.questionText)] : [desc(p.updatedAt)];
    [rows, total] = await Promise.all([base(db).where(and(...where)).orderBy(...order, asc(p.id)).limit(PAGE_SIZE).offset(offset), db.$count(p, and(...where))]);
  }
  return {
    total, keywordOnly, page: f.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    rows: rows.map(({ answerMarkdown, strategyName, customStrategy, ...r }) => ({ ...r, updatedAt: r.updatedAt.toISOString(), strategy: strategyLabel(strategyName, customStrategy), answerPreview: truncate(preview(answerMarkdown), 170), freshness: freshnessOf(r.asOfDate, r.stalenessReasons, stalenessDays) })),
  };
}
export type BankRow = Awaited<ReturnType<typeof listPairs>>["rows"][number];
const preview = (markdown: string) => markdown.slice(0, 600).replace(/\|[\s:|-]+\|/g, " ").replace(/\\/g, "").replace(/[|*]/g, " ").replace(/\s+/g, " ").trim();

/** Choices for the filter bar and edit forms. */
export async function bankOptions() {
  const db = await getDb();
  const [strategies, sources, people] = await Promise.all([
    db.select({ id: t.strategies.id, name: t.strategies.name, active: t.strategies.active }).from(t.strategies).orderBy(asc(t.strategies.sortOrder)),
    db.select({ id: t.sourceDocuments.id, title: t.sourceDocuments.title }).from(t.sourceDocuments).where(and(eq(t.sourceDocuments.kind, "bank"), sql`exists (select 1 from qa_pairs where qa_pairs.source_document_id = ${t.sourceDocuments.id})`)).orderBy(asc(t.sourceDocuments.title)),
    db.select({ id: t.users.id, name: t.users.name }).from(t.users).where(eq(t.users.status, "active")).orderBy(asc(t.users.name)),
  ]);
  return { strategies, sources, people };
}
export type BankOptions = Awaited<ReturnType<typeof bankOptions>>;

export async function getPair(id: string) {
  const db = await getDb();
  const [row] = await db.select({ pair: p, strategyName: t.strategies.name, ownerName: t.users.name, source: { id: t.sourceDocuments.id, title: t.sourceDocuments.title, prospect: t.sourceDocuments.prospect, consultant: t.sourceDocuments.consultant, docType: t.sourceDocuments.docType, isSample: t.sourceDocuments.isSample } })
    .from(p).leftJoin(t.strategies, eq(t.strategies.id, p.strategyId)).leftJoin(t.users, eq(t.users.id, p.ownerId)).leftJoin(t.sourceDocuments, eq(t.sourceDocuments.id, p.sourceDocumentId)).where(eq(p.id, id));
  if (!row) throw notFound("Pair");
  const { stalenessDays } = await getSettings();
  const merged = await db.select({ id: p.id, questionText: p.questionText, asOfDate: p.asOfDate, sourceTitle: t.sourceDocuments.title }).from(p).leftJoin(t.sourceDocuments, eq(t.sourceDocuments.id, p.sourceDocumentId)).where(eq(p.canonicalPairId, id));
  const { embedding: _vector, searchTsv: _tsv, embeddingModel: _model, ...pair } = row.pair;
  return { ...pair, createdAt: pair.createdAt.toISOString(), updatedAt: pair.updatedAt.toISOString(), strategy: strategyLabel(row.strategyName, pair.customStrategy), ownerName: row.ownerName, source: row.source, merged, freshness: freshnessOf(pair.asOfDate, pair.stalenessReasons, stalenessDays) };
}
export type PairDetail = Awaited<ReturnType<typeof getPair>>;

export async function listVersions(pairId: string) {
  const rows = await (await getDb()).select({ version: t.qaPairVersions.version, snapshot: t.qaPairVersions.snapshot, editedAt: t.qaPairVersions.editedAt, changeNote: t.qaPairVersions.changeNote, editor: t.users.name })
    .from(t.qaPairVersions).leftJoin(t.users, eq(t.users.id, t.qaPairVersions.editedBy)).where(eq(t.qaPairVersions.pairId, pairId)).orderBy(desc(t.qaPairVersions.version));
  return rows.map((r) => ({ ...r, snapshot: r.snapshot as Snapshot, editedAt: r.editedAt.toISOString() }));
}
export type PairVersion = Awaited<ReturnType<typeof listVersions>>[number];

export type Snapshot = { questionText: string; questionNumber: string; sectionPath: string[]; answerBlocks: Block[]; answerMarkdown: string; strategyId: string | null; customStrategy: string | null; category: string; asOfDate: string | null; ownerId: string | null; complianceStatus: ComplianceStatus; stalenessReasons: string[] };
type Stored = typeof p.$inferSelect;
const snapshotOf = (r: Snapshot | Stored): Snapshot => ({
  questionText: r.questionText, questionNumber: r.questionNumber, sectionPath: r.sectionPath, answerBlocks: r.answerBlocks, answerMarkdown: r.answerMarkdown, strategyId: r.strategyId ?? null, customStrategy: r.customStrategy ?? null,
  category: r.category, asOfDate: r.asOfDate ?? null, ownerId: r.ownerId ?? null, complianceStatus: r.complianceStatus, stalenessReasons: r.stalenessReasons,
});

export const PairPatch = z.object({
  expectedVersion: z.number().int(), changeNote: z.string().trim().max(300).optional(),
  questionText: z.string().trim().min(1, "Enter the question").max(20_000), questionNumber: z.string().max(60), sectionPath: z.array(z.string().max(500)).max(8), answerBlocks: BlocksSchema,
  strategyId: z.uuid().nullable(), customStrategy: z.string().trim().max(120).nullable(), category: z.enum(CATEGORIES), asOfDate: dateField.nullable(), ownerId: z.uuid().nullable(), complianceStatus: z.enum(COMPLIANCE_STATUSES),
}).partial().required({ expectedVersion: true });
type Changes = Partial<Omit<Snapshot, "answerMarkdown" | "stalenessReasons">>;

/** Applies an edit inside a transaction: new version, recomputed staleness, and a cleared vector when the text changed. */
async function writeVersion(tx: Db, current: Stored, changes: Changes, user: CurrentUser, note: string): Promise<{ version: number; reindex: boolean }> {
  const merged = { ...snapshotOf(current), ...Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined)) } as Snapshot;
  if (isEmpty(merged.answerBlocks)) throw new AppError("bad_request", "The answer can't be empty.");
  const text = changes.answerBlocks !== undefined || changes.questionText !== undefined || changes.sectionPath !== undefined;
  const content = text || changes.asOfDate !== undefined;
  merged.answerMarkdown = blocksToMarkdown(merged.answerBlocks);
  if (changes.answerBlocks) merged.stalenessReasons = detectTimeSensitive(blocksToText(merged.answerBlocks));
  if (merged.complianceStatus === "Approved" && !can(user.role, "bank.approve")) {
    if (current.complianceStatus !== "Approved") throw new AppError("forbidden", "Only a reviewer, compliance or an admin can approve a pair.");
    // Approval covers the wording that was approved, so a contributor's edit needs a fresh look.
    if (content) merged.complianceStatus = "Needs Refresh";
  }
  const version = current.version + 1;
  await tx.update(p).set({ ...merged, version, updatedAt: new Date(), ...(text && { embedding: null, embeddingModel: null }), ...(merged.complianceStatus !== "Archived" && { canonicalPairId: null }) }).where(eq(p.id, current.id));
  await tx.insert(t.qaPairVersions).values({ pairId: current.id, version, snapshot: merged, editedBy: user.id, changeNote: note });
  return { version, reindex: text };
}
const lock = async (tx: Db, id: string) => {
  const [row] = await tx.select().from(p).where(eq(p.id, id)).for("update");
  if (!row) throw notFound("Pair");
  return row;
};

export async function updatePair(id: string, patch: z.output<typeof PairPatch>, user: CurrentUser): Promise<{ version: number }> {
  const { expectedVersion, changeNote, ...changes } = patch;
  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const current = await lock(tx as unknown as Db, id);
    if (current.version !== expectedVersion) throw new AppError("conflict", "Someone else changed this pair since you opened it. Reload to see their version.");
    return writeVersion(tx as unknown as Db, current, changes, user, changeNote || "Edited");
  });
  if (result.reindex) await enqueue("embed", { pairIds: [id] }, { userId: user.id });
  await audit(user.id, "bank.edited", "qa_pair", id, { version: result.version, fields: Object.keys(changes) });
  return { version: result.version };
}

export async function restoreVersion(id: string, version: number, user: CurrentUser): Promise<{ version: number }> {
  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const current = await lock(tx as unknown as Db, id);
    const [row] = await tx.select().from(t.qaPairVersions).where(and(eq(t.qaPairVersions.pairId, id), eq(t.qaPairVersions.version, version)));
    if (!row) throw notFound("Version");
    const s = row.snapshot as Snapshot;
    // Restoring brings back wording and tags. Approval and ownership stay as they are now.
    return writeVersion(tx as unknown as Db, current, { questionText: s.questionText, questionNumber: s.questionNumber, sectionPath: s.sectionPath, answerBlocks: s.answerBlocks, strategyId: s.strategyId, customStrategy: s.customStrategy, category: s.category, asOfDate: s.asOfDate }, user, `Restored version ${version}`);
  });
  await enqueue("embed", { pairIds: [id] }, { userId: user.id });
  await audit(user.id, "bank.restored", "qa_pair", id, { from: version, version: result.version });
  return { version: result.version };
}

export const BulkAction = z.object({
  ids: z.array(z.uuid()).min(1, "Select at least one pair").max(1000),
  set: z.union([z.object({ strategyId: z.uuid() }), z.object({ category: z.enum(CATEGORIES) }), z.object({ ownerId: z.uuid().nullable() }), z.object({ complianceStatus: z.enum(COMPLIANCE_STATUSES) })]),
});
export async function bulkUpdate(input: z.output<typeof BulkAction>, user: CurrentUser): Promise<{ updated: number }> {
  const db = await getDb();
  const set: Changes = "strategyId" in input.set ? { ...input.set, customStrategy: null } : input.set;
  const note = "strategyId" in set ? "Strategy changed in bulk" : "category" in set ? "Category changed in bulk" : "ownerId" in set ? "Owner changed in bulk" : `Marked ${set.complianceStatus} in bulk`;
  let updated = 0;
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(p).where(inArray(p.id, input.ids)).for("update");
    for (const row of rows) {
      if (Object.entries(set).every(([k, v]) => row[k as keyof Stored] === v)) continue;
      await writeVersion(tx as unknown as Db, row, set, user, note);
      updated++;
    }
  });
  await audit(user.id, "bank.bulk", "qa_pair", null, { updated, fields: Object.keys(input.set) });
  return { updated };
}

export async function listSavedFilters(userId: string) {
  return (await getDb()).select({ id: t.savedFilters.id, name: t.savedFilters.name, query: t.savedFilters.query }).from(t.savedFilters).where(eq(t.savedFilters.userId, userId)).orderBy(asc(t.savedFilters.name));
}
export { snapshotOf, writeVersion, lock };
