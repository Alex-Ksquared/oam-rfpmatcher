import "server-only";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq, isNull } from "drizzle-orm";
import { blocksToMarkdown, blocksToText, markdownToBlocks } from "@/lib/blocks";
import { detectTimeSensitive } from "@/lib/staleness";
import { getDb, t } from "@/server/db";
import { runNow } from "@/server/jobs";
import { storage } from "@/server/storage";
import { DEMO_USERS } from "./base";
import { parseSampleDocument } from "./sample-bank-parse";

export const SAMPLE_BANK_FILES = ["2024-micro-cap-rfp.md", "2025-small-cap-ddq.md", "2025-global-pension-questionnaire.md", "2026-firm-wide-ddq.md"];

/** Inserts the fictional historical responses once, then embeds them. */
export async function seedSampleBank(): Promise<void> {
  const db = await getDb();
  const existing = new Set((await db.select({ filename: t.sourceDocuments.filename }).from(t.sourceDocuments).where(eq(t.sourceDocuments.isSample, true))).map((d) => d.filename));
  const strategies = new Map((await db.select().from(t.strategies)).map((s) => [s.name, s.id]));
  const users = new Map((await db.select().from(t.users)).map((u) => [u.email, u.id]));
  const ownerId = (role: string | null) => { const demo = DEMO_USERS.find((u) => u.role === role); return demo ? (users.get(demo.email) ?? null) : null; };

  for (const filename of SAMPLE_BANK_FILES) {
    if (existing.has(filename)) continue;
    const bytes = await readFile(path.join(process.cwd(), "samples", "bank", filename));
    const doc = parseSampleDocument(bytes.toString("utf8"));
    const documentId = randomUUID();
    const storageKey = `originals/${documentId}/${filename}`;
    await storage().put(storageKey, bytes, "text/markdown");
    await db.transaction(async (tx) => {
      await tx.insert(t.sourceDocuments).values({
        id: documentId, kind: "bank", batchId: randomUUID(), docType: doc.docType, filename, mime: "text/markdown", byteSize: bytes.byteLength, storageKey, title: doc.title,
        prospect: doc.prospect, strategyId: strategies.get(doc.strategy) ?? null, asOfDate: doc.asOfDate, isSample: true, uploadedBy: ownerId("contributor"), parseStatus: "committed",
      });
      const values = doc.pairs.map((p) => {
        const answerBlocks = markdownToBlocks(p.answer);
        return {
          id: randomUUID(), sourceDocumentId: documentId, sectionPath: [p.section], questionNumber: p.number, questionText: p.question, answerBlocks, answerMarkdown: blocksToMarkdown(answerBlocks),
          strategyId: strategies.get(p.firmWide ? "Firm-Wide" : doc.strategy) ?? null, category: p.category, asOfDate: p.asOfDate, ownerId: ownerId(p.owner), complianceStatus: p.status,
          stalenessReasons: detectTimeSensitive(blocksToText(answerBlocks)), version: 1,
        };
      });
      await tx.insert(t.qaPairs).values(values);
      await tx.insert(t.qaPairVersions).values(values.map(({ id, sourceDocumentId: _source, version, ...snapshot }) => ({ pairId: id, version, snapshot, editedBy: ownerId("contributor"), changeNote: "Imported from sample data" })));
    });
  }

  const missing = await db.select({ id: t.qaPairs.id }).from(t.qaPairs).where(isNull(t.qaPairs.embedding));
  if (missing.length) await runNow("embed", { pairIds: missing.map((m) => m.id) }).catch((error) => console.error("Sample bank embeddings were not created:", error instanceof Error ? error.message : error));
}
