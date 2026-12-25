import "server-only";
import ExcelJS from "exceljs";
import { blocksToText } from "@/lib/blocks";
import type { QuestionStatus } from "@/lib/types";
import { formatDate, hasPlaceholder } from "@/lib/verify";
import { todayInChicago } from "./filename";
import { splitMarkers } from "./layout";
import { FIRM, internalOf, questionsOf, type ExportModel, type ExportQuestion } from "./model";

const LINE = { style: "thin" as const, color: { argb: "FFC9CDD4" } };
const BORDER = { top: LINE, bottom: LINE, left: LINE, right: LINE };
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const TOP: Partial<ExcelJS.Alignment> = { vertical: "top", horizontal: "left", wrapText: true };
const FONT = "Calibri", SIZE = 11;
/** Points per wrapped line at 11 pt, and the tallest row Excel can show. */
const LINE_PT = 15, MAX_ROW_PT = 409;
const STATUS_FILL: Record<QuestionStatus, string> = { Approved: "FFE3F3E8", Drafted: "FFE8ECF4", "Needs SME": "FFFCF0D6", Unreviewed: "FFEAEDF1" };

export async function renderXlsx(model: ExportModel): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.creator = FIRM;
  book.lastModifiedBy = FIRM;
  book.title = `${model.cover.title}: Response to Request for Proposal`;
  book.company = FIRM;
  book.created = book.modified = new Date();
  const argb = `FF${model.brand.primary.replace("#", "").toUpperCase()}`;
  summarySheet(book, model, argb);
  responseSheet(book, model, argb);
  if (model.mode === "internal") provenanceSheet(book, model, argb);
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** Lines a text takes once Excel wraps it. Slightly pessimistic, so nothing is cut off. */
export function wrappedLines(text: string, columnChars: number): number {
  const width = columnChars * 1.08;
  return text.split("\n").reduce((n, line) => {
    let lines = 1, used = 0;
    for (const word of line.split(/(?<=[\s-])/)) {
      if (used + word.trimEnd().length > width && used > 0) { lines++; used = 0; }
      used += word.length;
      while (used > width) { lines++; used -= width; }
    }
    return n + lines;
  }, 0);
}
/** Splits an answer taller than Excel's row limit into pieces that each fit, preferring paragraph breaks. */
export function splitForRows(text: string, columnChars: number, maxLines = Math.floor(MAX_ROW_PT / LINE_PT) - 1): string[] {
  if (wrappedLines(text, columnChars) <= maxLines) return [text];
  const parts: string[] = [];
  let current = "";
  const units = text.split(/(?<=\n)/).flatMap((line) => (wrappedLines(line, columnChars) > maxLines / 2 ? line.split(/(?<=[.!?;]\s)/) : [line]));
  for (const unit of units.flatMap((u) => (wrappedLines(u, columnChars) > maxLines ? u.split(/(?<=\s)/) : [u]))) {
    if (current && wrappedLines((current + unit).trimEnd(), columnChars) > maxLines) { parts.push(current.trimEnd()); current = ""; }
    current += current ? unit : unit.trimStart();
  }
  if (current.trim()) parts.push(current.trimEnd());
  return parts;
}

function header(sheet: ExcelJS.Worksheet, argb: string) {
  const row = sheet.getRow(1);
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: FONT, size: SIZE, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = fill(argb);
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.border = BORDER;
  });
}
function printSetup(sheet: ExcelJS.Worksheet, landscape: boolean, repeatHeader: boolean) {
  sheet.pageSetup = { paperSize: 1 as ExcelJS.PaperSize, orientation: landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 }, ...(repeatHeader && { printTitlesRow: "1:1" }) };
  sheet.headerFooter.oddFooter = `&L${FIRM}&CConfidential&RPage &P of &N`;
}

function summarySheet(book: ExcelJS.Workbook, model: ExportModel, argb: string) {
  const { cover, stats } = model;
  const sheet = book.addWorksheet("Cover & Summary", { views: [{ showGridLines: false }] });
  sheet.columns = [{ width: 30 }, { width: 70 }];
  const add = (label: string, value: ExcelJS.CellValue, style?: (cell: ExcelJS.Cell) => void) => {
    const row = sheet.addRow([label, value]);
    row.getCell(1).font = { name: FONT, size: SIZE, color: { argb: "FF5B6472" } };
    row.getCell(2).font = { name: FONT, size: SIZE };
    row.eachCell((c) => { c.alignment = TOP; c.border = { bottom: LINE }; });
    row.height = Math.max(18, wrappedLines(String(value ?? ""), 70) * LINE_PT + 3);
    if (model.mode === "internal" && typeof value === "string" && splitMarkers(value).some((p) => p.marker)) row.getCell(2).fill = fill("FFFFF3B0");
    style?.(row.getCell(2));
  };
  const heading = (text: string, size: number) => {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, 2);
    row.getCell(1).font = { name: FONT, size, bold: true, color: { argb } };
    row.getCell(1).alignment = { vertical: "middle", wrapText: true };
    row.height = Math.max(24, wrappedLines(text, 100 * (SIZE / size)) * size * 1.45);
  };
  heading(FIRM, 18);
  heading("Response to Request for Proposal", 13);
  sheet.addRow([]);
  add("RFP title", cover.title);
  if (cover.rfpId) add("RFP ID", cover.rfpId, (c) => { c.numFmt = "@"; });
  add("Prospect or consultant", cover.preparedFor);
  add("Strategy", cover.strategy);
  add("Submission date", cover.dateLong);
  const contact = [cover.contact.name, cover.contact.title, cover.contact.phone, cover.contact.email, cover.contact.address].filter(Boolean);
  add("Contact", (contact.every(hasPlaceholder) ? contact.slice(0, 1) : contact).join("\n"));
  add("Confidentiality", cover.confidentiality);
  sheet.addRow([]);
  heading("Completion", 13);
  add("Total questions", stats.total);
  if (model.mode === "internal") {
    const s = model.internalStats;
    add("Approved", s.approved);
    add("Drafted", s.drafted);
    add("Needs SME", s.needsSme);
    add("Unreviewed", s.unreviewed);
    add("Open [VERIFY] markers in answers", s.openVerify);
    add("Answers over limit", s.overLimit);
  } else add("Responses provided", stats.answered);
  const done = model.mode === "internal" ? model.internalStats.approved : stats.answered;
  add("Progress", stats.total ? done / stats.total : 0, (cell) => {
    cell.numFmt = "0%";
    sheet.addConditionalFormatting({ ref: cell.address, rules: [{ type: "dataBar", priority: 1, gradient: false, minLength: 0, maxLength: 100, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 1 }], color: { argb: "FF9DB2D6" } } as unknown as ExcelJS.ConditionalFormattingRule] });
  });
  printSetup(sheet, false, false);
}

function responseSheet(book: ExcelJS.Workbook, model: ExportModel, argb: string) {
  const questions = questionsOf(model);
  const attachments = questions.some((q) => q.wantsAttachment);
  const internal = model.mode === "internal";
  const sheet = book.addWorksheet("RFP Responses", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Section", width: 26 }, { header: "Question #", width: 12, style: { numFmt: "@" } }, { header: "Question Text", width: 60 }, { header: "Final Answer", width: 100 },
    { header: "Word Count", width: 9 }, { header: "Limit", width: 14 }, { header: "Status", width: 13 }, ...(attachments ? [{ header: "Attachments / Notes", width: 28 }] : []),
  ];
  for (const q of questions) {
    const review = internalOf(q);
    const question = [q.text, ...q.subQuestions].join("\n");
    const section = q.sectionPath.join(" / ");
    // Excel cannot show a row taller than 409 pt, so a very long answer continues on the next row.
    const parts = splitForRows(blocksToText(q.answer), 100);
    parts.forEach((text, i) => {
      const status = review ? review.status : q.answered ? "Complete" : "";
      const row = sheet.addRow([section, q.number, i ? `${q.number ? `${q.number} ` : ""}(continued)` : question, text, i || !q.answered ? null : q.wordCount, i ? "" : q.limits, i ? "" : status, ...(attachments ? [i || !q.wantsAttachment ? "" : "Attachment requested"] : [])]);
      row.eachCell({ includeEmpty: true }, (cell) => { cell.font = { name: FONT, size: SIZE }; cell.alignment = TOP; cell.border = BORDER; });
      row.getCell(2).numFmt = "@";
      row.getCell(5).alignment = { ...TOP, horizontal: "right" };
      const lines = Math.max(wrappedLines(section, 26), wrappedLines(i ? "" : question, 60), wrappedLines(text, 100), 1);
      row.height = Math.min(MAX_ROW_PT, lines * LINE_PT + 4);
      if (review) {
        row.getCell(7).fill = fill(STATUS_FILL[review.status]);
        if (review.overLimit && !i) row.getCell(5).font = { name: FONT, size: SIZE, bold: true, color: { argb: "FFA92A22" } };
        const segments = splitMarkers(text);
        if (segments.some((s) => s.marker)) {
          row.getCell(4).value = { richText: segments.map((s) => ({ text: s.text, font: { name: FONT, size: SIZE, ...(s.marker && { bold: true, color: { argb: "FF8F5A00" } }) } })) };
          row.getCell(4).fill = fill("FFFFF3B0");
        }
      }
    });
  }
  header(sheet, argb);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: sheet.rowCount, column: sheet.columnCount } };
  printSetup(sheet, true, true);
}

function provenanceSheet(book: ExcelJS.Workbook, model: Extract<ExportModel, { mode: "internal" }>, argb: string) {
  const sheet = book.addWorksheet("Internal Provenance", { views: [{ state: "frozen", ySplit: 1, xSplit: 2 }], properties: { tabColor: { argb: "FFA92A22" } } });
  const match = (n: number) => [{ header: `Match #${n} %`, width: 9 }, { header: `Match #${n} source`, width: 34 }, { header: `Match #${n} vintage`, width: 13 }];
  sheet.columns = [{ header: "Section", width: 26 }, { header: "Question #", width: 12, style: { numFmt: "@" } }, ...match(1), ...match(2), ...match(3), { header: "No strong prior match", width: 13 }, { header: "[VERIFY] markers", width: 46 }, { header: "Assignee", width: 20 }, { header: "Last edited by", width: 20 }, { header: "Last edited at", width: 18 }];
  const BANDS = { exact: "FFD6EADC", strong: "FFE3F3E8", partial: "FFFCF0D6", weak: "FFE9ECF0" };
  for (const q of questionsOf(model) as ExportQuestion[]) {
    const r = internalOf(q)!;
    const cells = [0, 1, 2].flatMap((i) => { const m = r.matches[i]; return m ? [m.scorePct / 100, m.source, m.vintage] : [null, "No match found", ""]; });
    const markers = r.verifyMarkers.join("\n");
    const section = q.sectionPath.join(" / ");
    const row = sheet.addRow([section, q.number, ...cells, r.noStrongMatch ? "Yes" : "", markers, r.assignee, r.editedBy, r.editedAt ? `${formatDate(todayInChicago(r.editedAt))} ${r.editedAt.toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" })} CT` : ""]);
    row.eachCell({ includeEmpty: true }, (cell) => { cell.font = { name: FONT, size: SIZE }; cell.alignment = TOP; cell.border = BORDER; });
    row.getCell(2).numFmt = "@";
    [3, 6, 9].forEach((c, i) => { row.getCell(c).numFmt = "0%"; if (r.matches[i]) row.getCell(c).fill = fill(BANDS[r.matches[i]!.band]); });
    if (r.noStrongMatch) row.getCell(12).fill = fill("FFFCF0D6");
    if (markers) row.getCell(13).fill = fill("FFFFF3B0");
    row.height = Math.min(MAX_ROW_PT, Math.max(wrappedLines(section, 26), wrappedLines(markers, 46), ...[4, 7, 10].map((c) => wrappedLines(String(row.getCell(c).value ?? ""), 34)), 1) * LINE_PT + 4);
  }
  header(sheet, argb);
  sheet.getRow(1).height = 34;
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: sheet.rowCount, column: sheet.columnCount } };
  printSetup(sheet, true, true);
}
