import "server-only";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { blocksToMarkdown, blocksToText, isEmpty } from "@/lib/blocks";
import { detectTimeSensitive } from "@/lib/staleness";
import { CATEGORIES, DOCUMENT_TYPES, type Block, type Role, type SourceBlock } from "@/lib/types";
import { can } from "@/lib/permissions";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { classifyCategory } from "@/server/ingest/classify";
import { sourceToBlocks } from "@/server/ingest/convert";
import { parseLabel } from "@/server/ingest/labels";
import { enqueue } from "@/server/jobs";
import { BlocksSchema, dateField } from "./schemas";

export type StagingRow = typeof t.stagingPairs.$inferSelect;
export async function getBatch(batchId: string) {
  const db = await getDb();
  const documents = await db.select().from(t.sourceDocuments).where(and(eq(t.sourceDocuments.batchId, batchId), eq(t.sourceDocuments.kind, "bank"))).orderBy(asc(t.sourceDocuments.createdAt));
  if (!documents.length) throw notFound("Upload");
  const pairs = await db.select().from(t.stagingPairs).where(eq(t.stagingPairs.batchId, batchId)).orderBy(asc(t.stagingPairs.sourceDocumentId), asc(t.stagingPairs.orderIndex));
  return { documents, pairs };
}
export type Batch = Awaited<ReturnType<typeof getBatch>>;

const pairId = z.uuid();
export const StagingPatch = z.discriminatedUnion("op", [
  z.object({ op: z.literal("edit"), pairId, values: z.object({
    questionNumber: z.string().max(60).optional(), questionText: z.string().trim().min(1, "Enter the question").max(20_000).optional(), sectionPath: z.array(z.string().max(500)).max(8).optional(), answerBlocks: BlocksSchema.optional(),
    category: z.enum(CATEGORIES).optional(), strategyId: z.uuid().nullable().optional(), asOfDate: dateField.nullable().optional(), ownerId: z.uuid().nullable().optional(),
  }) }),
  /** Moves a boundary. Both ends are inclusive source block indexes. */
  z.object({ op: z.literal("range"), pairId, from: z.number().int().min(0), to: z.number().int().min(0) }),
  /** Starts a new pair at a source block that is now inside this pair's answer. */
  z.object({ op: z.literal("split"), pairId, at: z.number().int().min(0) }),
  z.object({ op: z.literal("merge"), pairId }),
  z.object({ op: z.literal("state"), pairIds: z.array(z.uuid()).min(1).max(5000), state: z.enum(["pending", "accepted", "dropped"]) }),
  z.object({ op: z.literal("document"), documentId: z.uuid(), values: z.object({
    title: z.string().trim().min(1, "Enter a title").max(300).optional(), prospect: z.string().max(200).nullable().optional(), consultant: z.string().max(200).nullable().optional(), strategyId: z.uuid().nullable().optional(),
    customStrategy: z.string().max(120).nullable().optional(), asOfDate: dateField.nullable().optional(), docType: z.enum(DOCUMENT_TYPES).optional(),
  }) }),
]);

export async function patchStaging(batchId: string, patch: z.output<typeof StagingPatch>, user: CurrentUser): Promise<void> {
  const db = await getDb();
  if (patch.op === "document") {
    const updated = await db.update(t.sourceDocuments).set(patch.values).where(and(eq(t.sourceDocuments.id, patch.documentId), eq(t.sourceDocuments.batchId, batchId), ne(t.sourceDocuments.parseStatus, "committed"))).returning({ id: t.sourceDocuments.id });
    if (!updated.length) throw notFound("Document");
    return;
  }
  if (patch.op === "state") {
    await db.update(t.stagingPairs).set({ reviewState: patch.state }).where(and(eq(t.stagingPairs.batchId, batchId), inArray(t.stagingPairs.id, patch.pairIds), ne(t.stagingPairs.reviewState, "committed")));
    return;
  }
  await db.transaction(async (tx) => {
    const [pair] = await tx.select().from(t.stagingPairs).where(and(eq(t.stagingPairs.id, patch.pairId), eq(t.stagingPairs.batchId, batchId))).for("update");
    if (!pair) throw notFound("Pair");
    if (pair.reviewState === "committed") throw new AppError("conflict", "This pair is already in the bank. Edit it there.");
    const save = (values: Partial<StagingRow>) => tx.update(t.stagingPairs).set(values).where(eq(t.stagingPairs.id, pair.id));

    if (patch.op === "edit") {
      const { category, strategyId, asOfDate, ownerId, ...columns } = patch.values;
      const meta = Object.fromEntries(Object.entries({ category, strategyId, asOfDate, ownerId }).filter(([, v]) => v !== undefined));
      const metadata = { ...pair.metadata, ...meta, ...(columns.answerBlocks && { timeSensitive: undefined }) };
      return void (await save({ ...columns, metadata: { ...metadata, flags: remainingFlags(metadata.flags, { ...pair, ...columns }) } }));
    }
    const [doc] = await tx.select({ blocks: t.sourceDocuments.blocks }).from(t.sourceDocuments).where(eq(t.sourceDocuments.id, pair.sourceDocumentId));
    const blocks = doc?.blocks ?? [];
    const range = pair.metadata.sourceRange;
    if (patch.op === "merge") {
      const [next] = await tx.select().from(t.stagingPairs).where(and(eq(t.stagingPairs.sourceDocumentId, pair.sourceDocumentId), sql`${t.stagingPairs.orderIndex} > ${pair.orderIndex}`, inArray(t.stagingPairs.reviewState, ["pending", "accepted"]))).orderBy(asc(t.stagingPairs.orderIndex)).limit(1);
      if (!next) throw new AppError("bad_request", "There is no later pair in this document to merge with.");
      const heading: Block = { type: "paragraph", runs: [{ text: [next.questionNumber, next.questionText].filter(Boolean).join(" "), bold: true }] };
      const answerBlocks = [...pair.answerBlocks, heading, ...next.answerBlocks];
      const nextRange = next.metadata.sourceRange;
      await save({ answerBlocks, metadata: { ...pair.metadata, timeSensitive: undefined, flags: remainingFlags(pair.metadata.flags, { ...pair, answerBlocks }), ...(range && nextRange && { sourceRange: [range[0], Math.max(range[1], nextRange[1])] as [number, number] }) } });
      await tx.delete(t.stagingPairs).where(eq(t.stagingPairs.id, next.id));
      return;
    }
    if (!range || blocks[range[0]]?.kind === "table") throw new AppError("bad_request", "This pair comes from a table row, so its boundary can't be moved. Edit the text instead.");
    if (patch.op === "range") {
      if (patch.to < patch.from || patch.to >= blocks.length) throw new AppError("bad_request", "The end must come after the start.");
      const answerBlocks = sourceToBlocks(blocks.slice(patch.from, patch.to + 1));
      await save({ answerBlocks, metadata: { ...pair.metadata, timeSensitive: undefined, sourceRange: [Math.min(range[0], patch.from), patch.to], flags: remainingFlags(pair.metadata.flags, { ...pair, answerBlocks }) } });
      return;
    }
    if (patch.at <= range[0] || patch.at > range[1]) throw new AppError("bad_request", "Choose a paragraph inside this pair, after its question.");
    const first = splitAt(blocks, range, patch.at);
    await tx.update(t.stagingPairs).set({ orderIndex: sql`${t.stagingPairs.orderIndex} + 1` }).where(and(eq(t.stagingPairs.sourceDocumentId, pair.sourceDocumentId), sql`${t.stagingPairs.orderIndex} > ${pair.orderIndex}`));
    const questionEnd = answerStart(blocks, range, pair.answerBlocks);
    const kept = sourceToBlocks(blocks.slice(questionEnd, patch.at));
    await save({ answerBlocks: kept, metadata: { ...pair.metadata, timeSensitive: undefined, sourceRange: [range[0], patch.at - 1] } });
    await tx.insert(t.stagingPairs).values({ ...first, batchId, sourceDocumentId: pair.sourceDocumentId, orderIndex: pair.orderIndex + 1, sectionPath: pair.sectionPath, confidence: 0.9, metadata: { ...pair.metadata, timeSensitive: undefined, category: classifyCategory(first.questionText, pair.sectionPath), page: blocks[patch.at]?.page ?? pair.metadata.page, flags: [], sourceRange: [patch.at, range[1]] } });
  });
  await audit(user.id, `staging.${patch.op}`, "staging_pair", patch.pairId);
}
const remainingFlags = (flags: string[] | undefined, pair: { questionNumber: string; answerBlocks: Block[] }) =>
  (flags ?? []).filter((f) => !(f === "No answer found" && !isEmpty(pair.answerBlocks)) && !(f === "No question number" && pair.questionNumber) && f !== "Check where this answer ends");

/** The question may span several paragraphs, so the answer starts where its first text appears. */
function answerStart(blocks: SourceBlock[], range: [number, number], answer: Block[]): number {
  const lead = blocksToText(answer.slice(0, 1)).replace(/^\W+/, "").slice(0, 40);
  const found = lead ? blocks.findIndex((b) => b.index > range[0] && b.index <= range[1] && b.text.includes(lead)) : -1;
  return found > 0 ? found : range[0] + 1;
}
function splitAt(blocks: SourceBlock[], range: [number, number], at: number) {
  const block = blocks[at]!;
  if (block.kind === "table" || !block.text.trim()) throw new AppError("bad_request", "Choose the paragraph that holds the new question.");
  const own = block.label && block.label !== "•" ? { label: { number: block.label.replace(/[.:]+$/, "") }, rest: block.text } : parseLabel(block.text);
  return { questionNumber: own.label?.number ?? "", questionText: own.rest || block.text, answerBlocks: sourceToBlocks(blocks.slice(at + 1, range[1] + 1)) };
}

/** Moves reviewed pairs into the bank. Pairs with no answer stay in staging. */
export async function commitBatch(batchId: string, options: { approve: boolean }, user: CurrentUser): Promise<{ committed: number; left: number }> {
  if (options.approve && !can(user.role as Role, "bank.approve")) throw new AppError("forbidden", "Only a reviewer, compliance or an admin can add pairs as Approved.");
  const db = await getDb();
  const ids = await db.transaction(async (tx) => {
    const documents = new Map((await tx.select().from(t.sourceDocuments).where(eq(t.sourceDocuments.batchId, batchId))).map((d) => [d.id, d]));
    if (!documents.size) throw notFound("Upload");
    const staged = await tx.select().from(t.stagingPairs).where(and(eq(t.stagingPairs.batchId, batchId), inArray(t.stagingPairs.reviewState, ["pending", "accepted"]))).orderBy(asc(t.stagingPairs.orderIndex)).for("update");
    const ready = staged.filter((p) => !isEmpty(p.answerBlocks));
    const undated = [...documents.values()].find((d) => !d.asOfDate && ready.some((p) => p.sourceDocumentId === d.id && !p.metadata.asOfDate));
    if (undated) throw new AppError("bad_request", `Enter the as-of date for “${undated.title}” first. It decides when its figures count as stale.`);
    const rows = ready.map((p): typeof t.qaPairs.$inferInsert => {
      const doc = documents.get(p.sourceDocumentId)!;
      const strategyId = p.metadata.strategyId ?? doc.strategyId;
      return {
        sourceDocumentId: doc.id, sectionPath: p.sectionPath, questionNumber: p.questionNumber, questionText: p.questionText, answerBlocks: p.answerBlocks, answerMarkdown: blocksToMarkdown(p.answerBlocks),
        strategyId, customStrategy: p.metadata.strategyId ? null : doc.customStrategy, category: p.metadata.category ?? classifyCategory(p.questionText, p.sectionPath), asOfDate: p.metadata.asOfDate ?? doc.asOfDate, sourcePage: p.metadata.page ?? null,
        ownerId: p.metadata.ownerId ?? user.id, complianceStatus: options.approve ? "Approved" : "Needs Refresh", stalenessReasons: p.metadata.timeSensitive ?? detectTimeSensitive(blocksToText(p.answerBlocks)),
      };
    });
    const inserted: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const created = await tx.insert(t.qaPairs).values(rows.slice(i, i + 100)).returning({ id: t.qaPairs.id });
      await tx.insert(t.qaPairVersions).values(created.map((c, j) => { const { sourceDocumentId: _source, ...snapshot } = rows[i + j]!; return { pairId: c.id, version: 1, snapshot: snapshot as Record<string, unknown>, editedBy: user.id, changeNote: "Added from staging" }; }));
      inserted.push(...created.map((c) => c.id));
    }
    if (ready.length) await tx.update(t.stagingPairs).set({ reviewState: "committed" }).where(inArray(t.stagingPairs.id, ready.map((p) => p.id)));
    const open = new Set(staged.filter((p) => !ready.includes(p)).map((p) => p.sourceDocumentId));
    const finished = [...documents.values()].filter((d) => d.parseStatus === "parsed" && !open.has(d.id)).map((d) => d.id);
    if (finished.length) await tx.update(t.sourceDocuments).set({ parseStatus: "committed" }).where(inArray(t.sourceDocuments.id, finished));
    return { inserted, left: staged.length - ready.length };
  });
  if (ids.inserted.length) await enqueue("embed", { pairIds: ids.inserted }, { userId: user.id });
  await audit(user.id, "bank.committed", "batch", batchId, { pairs: ids.inserted.length, approved: options.approve });
  return { committed: ids.inserted.length, left: ids.left };
}

/** Uploads that still have pairs to review, newest first. */
export async function openBatches() {
  const db = await getDb();
  const rows = await db.select({ batchId: t.sourceDocuments.batchId, title: t.sourceDocuments.title, status: t.sourceDocuments.parseStatus, createdAt: t.sourceDocuments.createdAt, pairs: sql<number>`(select count(*)::int from staging_pairs s where s.source_document_id = "source_documents"."id" and s.review_state in ('pending', 'accepted'))` })
    .from(t.sourceDocuments).where(and(eq(t.sourceDocuments.kind, "bank"), inArray(t.sourceDocuments.parseStatus, ["uploaded", "parsing", "parsed"]))).orderBy(asc(t.sourceDocuments.createdAt));
  const batches = new Map<string, { batchId: string; titles: string[]; pairs: number }>();
  for (const r of rows) {
    if (r.status === "parsed" && !r.pairs) continue;
    const batch = batches.get(r.batchId!) ?? { batchId: r.batchId!, titles: [], pairs: 0 };
    batch.titles.push(r.title); batch.pairs += r.pairs;
    batches.set(r.batchId!, batch);
  }
  return [...batches.values()].reverse();
}
