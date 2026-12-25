import "server-only";
import { asc, eq } from "drizzle-orm";
import { blocksToText } from "@/lib/blocks";
import { freshnessOf, freshnessReason } from "@/lib/staleness";
import { getDb, t } from "@/server/db";
import { getSettings, strategyLabel } from "@/server/settings";

const COLUMNS: [header: string, width: number][] = [["Source", 32], ["Prospect", 24], ["Section", 26], ["Question #", 12], ["Question", 58], ["Answer", 95], ["Strategy", 20], ["Category", 26], ["As of", 12], ["Owner", 20], ["Status", 15], ["Freshness", 11], ["Freshness reason", 34], ["Version", 9], ["Merged into", 14]];
const lines = (s: string, width: number) => s.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / width)), 0);

/** The whole bank for offline review, archived pairs included so provenance is complete. */
export async function exportBank(): Promise<Buffer> {
  const { default: ExcelJS } = await import("exceljs");
  const db = await getDb();
  const { stalenessDays } = await getSettings();
  const rows = await db.select({ pair: t.qaPairs, strategy: t.strategies.name, owner: t.users.name, source: t.sourceDocuments.title, prospect: t.sourceDocuments.prospect }).from(t.qaPairs)
    .leftJoin(t.strategies, eq(t.strategies.id, t.qaPairs.strategyId)).leftJoin(t.users, eq(t.users.id, t.qaPairs.ownerId)).leftJoin(t.sourceDocuments, eq(t.sourceDocuments.id, t.qaPairs.sourceDocumentId))
    .orderBy(asc(t.sourceDocuments.title), asc(t.qaPairs.createdAt), asc(t.qaPairs.questionNumber));
  const book = new ExcelJS.Workbook();
  book.creator = "OAM RFP Matcher";
  const sheet = book.addWorksheet("Q&A bank", { views: [{ state: "frozen", ySplit: 1 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
  sheet.columns = COLUMNS.map(([header, width]) => ({ header, width }));
  sheet.getColumn(4).numFmt = "@";
  for (const { pair, ...r } of rows) {
    const answer = blocksToText(pair.answerBlocks);
    const fresh = freshnessOf(pair.asOfDate, pair.stalenessReasons, stalenessDays);
    // Excel cells hold 32,767 characters and show at most 409 points of height.
    const row = sheet.addRow([r.source ?? "", r.prospect ?? "", pair.sectionPath.join(" > "), pair.questionNumber, pair.questionText, answer.length > 32_000 ? `${answer.slice(0, 32_000)}\n[Cut at Excel's cell limit]` : answer, strategyLabel(r.strategy, pair.customStrategy), pair.category, pair.asOfDate ?? "", r.owner ?? "", pair.complianceStatus, fresh, freshnessReason(pair.asOfDate, pair.stalenessReasons, fresh), pair.version, pair.canonicalPairId ? pair.canonicalPairId.slice(0, 8) : ""]);
    row.height = Math.min(409, Math.max(lines(answer, 98), lines(pair.questionText, 58), 1) * 14.5 + 4);
  }
  sheet.eachRow((row, n) => row.eachCell({ includeEmpty: true }, (cell) => {
    cell.alignment = { vertical: "top", wrapText: true };
    cell.border = Object.fromEntries((["top", "left", "bottom", "right"] as const).map((s) => [s, { style: "thin", color: { argb: "FFD5D9E0" } }]));
    if (n === 1) { cell.font = { bold: true }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8ECF4" } }; }
  }));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: COLUMNS.length } };
  return Buffer.from(await book.xlsx.writeBuffer());
}
