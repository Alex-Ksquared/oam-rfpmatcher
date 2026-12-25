import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/server/db";
import { isNearDuplicate, mergePairs, findDuplicates } from "@/server/bank/duplicates";
import { exportBank } from "@/server/bank/export";
import { BankQuery, bulkUpdate, getPair, listPairs, listVersions, restoreVersion, updatePair } from "@/server/bank/service";
import { commitBatch, getBatch, openBatches, patchStaging } from "@/server/bank/staging";
import { createSourceDocument } from "@/server/ingest/documents";
import { runNow } from "@/server/jobs";
import { blocksToText, p } from "@/lib/blocks";
import type { CurrentUser } from "@/server/auth/session";
import { shadedResponse } from "../fixtures/documents";

const users: Record<string, CurrentUser> = {};
const upload = async (bytes: Uint8Array, filename = "response.docx", meta = {}) => {
  const doc = await createSourceDocument({ kind: "bank", filename, bytes, meta, userId: users.contributor!.id });
  await runNow("ingest", { documentId: doc.id }, users.contributor!.id);
  return doc;
};
const list = (q: Record<string, unknown> = {}) => listPairs(BankQuery.parse(q));
beforeAll(async () => { for (const u of await (await getDb()).select().from(t.users)) users[u.role] = { id: u.id, email: u.email, name: u.name, role: u.role }; });

describe("staging to bank", () => {
  let batchId = "";
  it("stages pairs without touching the bank", async () => {
    const doc = await upload(await shadedResponse());
    batchId = doc.batchId!;
    const batch = await getBatch(batchId);
    expect(batch.pairs.map((x) => x.questionNumber)).toEqual(["1", "2", "1"]);
    expect(batch.documents[0]).toMatchObject({ parseStatus: "parsed", asOfDate: "2025-03-14", prospect: "Sample County Pension Fund" });
    expect((await list()).total).toBe(0);
    expect(await openBatches()).toMatchObject([{ batchId, pairs: 3 }]);
  });
  it("moves a boundary, splits and merges back", async () => {
    let [pair] = (await getBatch(batchId)).pairs;
    const [from, to] = pair!.metadata.sourceRange!;
    await patchStaging(batchId, { op: "range", pairId: pair!.id, from: from + 1, to: to - 1 }, users.contributor!);
    expect(blocksToText((await getBatch(batchId)).pairs[0]!.answerBlocks)).not.toContain("continuous");
    await patchStaging(batchId, { op: "range", pairId: pair!.id, from: from + 1, to }, users.contributor!);
    await patchStaging(batchId, { op: "split", pairId: pair!.id, at: from + 2 }, users.contributor!);
    let pairs = (await getBatch(batchId)).pairs;
    expect(pairs).toHaveLength(4);
    expect(pairs[1]).toMatchObject({ questionNumber: "1", questionText: "The thesis is broken." });
    expect(blocksToText(pairs[0]!.answerBlocks)).toBe("We sell for three reasons.");
    await patchStaging(batchId, { op: "merge", pairId: pair!.id }, users.contributor!);
    pairs = (await getBatch(batchId)).pairs;
    expect(pairs).toHaveLength(3);
    expect(blocksToText(pairs[0]!.answerBlocks)).toMatch(/three reasons[\s\S]*thesis is broken[\s\S]*continuous/);
  });
  it("only lets reviewers add pairs as Approved, and leaves dropped pairs out", async () => {
    const { pairs } = await getBatch(batchId);
    await patchStaging(batchId, { op: "state", pairIds: [pairs[2]!.id], state: "dropped" }, users.contributor!);
    await expect(commitBatch(batchId, { approve: true }, users.contributor!)).rejects.toThrow(/reviewer/);
    expect(await commitBatch(batchId, { approve: true }, users.reviewer!)).toEqual({ committed: 2, left: 0 });
    expect(await openBatches()).toEqual([]);
    const result = await list();
    expect(result.total).toBe(2);
    expect(result.rows.every((r) => r.complianceStatus === "Approved" && r.version === 1)).toBe(true);
    await expect(patchStaging(batchId, { op: "merge", pairId: pairs[0]!.id }, users.contributor!)).rejects.toThrow(/already in the bank/);
  });
});

describe("editing", () => {
  it("versions edits, recomputes staleness and drops approval when a contributor changes wording", async () => {
    const id = (await list({ q: "sell discipline" })).rows[0]!.id;
    const before = await getPair(id);
    expect(before.stalenessReasons).toEqual([]);
    await updatePair(id, { expectedVersion: 1, category: "Portfolio Construction" }, users.contributor!);
    expect((await getPair(id)).complianceStatus).toBe("Approved");
    await updatePair(id, { expectedVersion: 2, answerBlocks: [p("Firm AUM was $10 million as of March 14, 2025.")] }, users.contributor!);
    expect(await getPair(id)).toMatchObject({ version: 3, complianceStatus: "Needs Refresh", freshness: "Stale" });
    await expect(updatePair(id, { expectedVersion: 1, questionNumber: "9" }, users.contributor!)).rejects.toThrow(/Someone else/);
    await expect(updatePair(id, { expectedVersion: 3, complianceStatus: "Approved" }, users.contributor!)).rejects.toThrow(/approve/);
    await restoreVersion(id, 1, users.reviewer!);
    expect(blocksToText((await getPair(id)).answerBlocks)).toBe(blocksToText(before.answerBlocks));
    expect((await listVersions(id)).map((v) => v.version)).toEqual([4, 3, 2, 1]);
  });
  it("filters by freshness and status", async () => {
    expect((await list({ freshness: "Stale" })).rows.every((r) => r.freshness === "Stale")).toBe(true);
    expect((await list({ status: "Archived" })).total).toBe(0);
    expect(BankQuery.parse({ strategy: "nope", page: "-3" })).toMatchObject({ strategy: undefined, page: 1 });
  });
});

describe("duplicates", () => {
  it("compares wording and meaning", () => {
    expect(isNearDuplicate("Describe your sell discipline.", "Please describe the firm's sell discipline", 0)).toBe(true);
    expect(isNearDuplicate("Describe your sell discipline.", "Describe your proxy voting policy.", 0.93)).toBe(false);
  });
  it("merges without losing provenance", async () => {
    const text = "Prepared for: Second Sample Fund\n\nSubmission Date: June 2, 2026\n\n1. Please describe your sell discipline.\n\nPositions are sold when the thesis breaks.\n\n2. Describe your trade rotation.\n\nOrders rotate daily.\n\n3. Describe your error correction policy.\n\nErrors are corrected promptly.";
    const doc = await upload(new TextEncoder().encode(text), "Pasted text.txt");
    await commitBatch(doc.batchId!, { approve: false }, users.contributor!);
    const group = (await findDuplicates()).find((g) => g.pairs.some((x) => /sell discipline/i.test(x.questionText)))!;
    expect(group.pairs).toHaveLength(2);
    const [keep, other] = group.pairs;
    await mergePairs({ canonicalId: keep!.id, otherIds: [other!.id], keepAsVersions: true }, users.reviewer!);
    const kept = await getPair(keep!.id), gone = await getPair(other!.id);
    expect(gone).toMatchObject({ complianceStatus: "Archived", canonicalPairId: keep!.id });
    expect(kept.merged.map((m) => m.id)).toEqual([other!.id]);
    const versions = await listVersions(keep!.id);
    expect(versions[0]!.version).toBe(kept.version);
    expect(blocksToText(versions[1]!.snapshot.answerBlocks)).toBe(blocksToText(other!.answerBlocks));
    expect((await findDuplicates()).some((g) => g.pairs.some((x) => x.id === keep!.id))).toBe(false);
  });
});

it("applies bulk changes and skips pairs that already match", async () => {
  const ids = (await list()).rows.map((r) => r.id);
  expect((await bulkUpdate({ ids, set: { category: "Other" } }, users.contributor!)).updated).toBeGreaterThan(0);
  expect((await bulkUpdate({ ids, set: { category: "Other" } }, users.contributor!)).updated).toBe(0);
  await expect(bulkUpdate({ ids, set: { complianceStatus: "Approved" } }, users.contributor!)).rejects.toThrow(/approve/);
});

it("exports the bank to Excel with text question numbers", async () => {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await exportBank()) as unknown as ArrayBuffer);
  const sheet = book.worksheets[0]!;
  expect(sheet.rowCount).toBe((await (await getDb()).$count(t.qaPairs)) + 1);
  expect(typeof sheet.getCell("D2").value).toBe("string");
});

it("sends a new RFP to its project, and records an unreadable file", async () => {
  const db = await getDb();
  const doc = await createSourceDocument({ kind: "new_rfp", filename: "rfp.pdf", bytes: readFileSync("samples/rfp/sample-small-cap-growth-rfp.pdf"), userId: users.contributor!.id });
  expect(await runNow("ingest", { documentId: doc.id })).toMatchObject({ questions: 46, projectId: expect.any(String) });
  const bad = await createSourceDocument({ kind: "bank", filename: "x.pdf", bytes: new TextEncoder().encode("%PDF-1.7 broken"), userId: null });
  await expect(runNow("ingest", { documentId: bad.id })).rejects.toThrow();
  const [row] = await db.select().from(t.sourceDocuments).where(eq(t.sourceDocuments.id, bad.id));
  expect(row).toMatchObject({ parseStatus: "failed", parseError: expect.stringContaining("PDF") });
});
