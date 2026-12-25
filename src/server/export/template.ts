import "server-only";
import ExcelJS from "exceljs";
import { blocksToText } from "@/lib/blocks";
import { normalizeText, squash } from "@/lib/text";
import { AppError } from "@/server/errors";
import { questionsOf, type ExportModel, type ExportQuestion } from "./model";

const ANSWER = /\b(answer|response|reply|comments? from (?:manager|respondent)|manager'?s? response)\b/i;
const NUMBERISH = /^(?:question|q|item|ref|no|number|#)\b.*(?:no|number|#)?\.?$|^#$/i;
const key = (s: string) => s.replace(/\s+/g, "").replace(/[.):]+$/, "").toLowerCase();

/**
 * Writes answers into a questionnaire the prospect issued as a workbook. A row is matched by its question text, or by its
 * question number when that number is unique in the RFP. Anything uncertain is left blank and reported.
 */
export async function fillTemplate(bytes: Buffer, model: ExportModel): Promise<{ bytes: Buffer; filled: number; unmatched: string[] }> {
  const book = new ExcelJS.Workbook();
  try { await book.xlsx.load(bytes as unknown as ArrayBuffer); } catch { throw new AppError("bad_request", "This file could not be read as an .xlsx workbook."); }
  const questions = questionsOf(model);
  const byText = new Map<string, ExportQuestion | null>(), byNumber = new Map<string, ExportQuestion | null>();
  for (const q of questions) {
    const text = squash(normalizeText(q.text));
    byText.set(text, byText.has(text) ? null : q);
    if (q.number) byNumber.set(key(q.number), byNumber.has(key(q.number)) ? null : q);
  }
  const done = new Set<string>();
  for (const sheet of book.worksheets) {
    let answerColumn = 0, headerRow = 0;
    sheet.eachRow((row, r) => {
      if (answerColumn) return;
      const headers: { c: number; text: string }[] = [];
      row.eachCell((cell, c) => headers.push({ c, text: cell.text.trim() }));
      const answer = headers.find((h) => h.text.length < 60 && ANSWER.test(h.text));
      if (answer && headers.some((h) => h.c !== answer.c && (/question|description|request/i.test(h.text) || NUMBERISH.test(h.text)))) { answerColumn = answer.c; headerRow = r; }
    });
    if (!answerColumn) continue;
    sheet.eachRow((row, r) => {
      if (r <= headerRow) return;
      let match: ExportQuestion | null | undefined;
      row.eachCell((cell, c) => {
        if (c === answerColumn || match) return;
        const text = cell.text.trim();
        if (text.length > 12) match = byText.get(squash(normalizeText(text)));
      });
      if (!match) row.eachCell((cell, c) => { if (c < answerColumn && !match && cell.text.trim().length <= 12) match = byNumber.get(key(cell.text)); });
      const target = row.getCell(answerColumn);
      if (!match || !match.answered || done.has(match.id) || (target.isMerged && target.master !== target)) return;
      const value = blocksToText(match.answer);
      if (value.length > 32_767) return;
      target.value = value;
      target.alignment = { ...target.alignment, wrapText: true, vertical: "top" };
      done.add(match.id);
    });
  }
  if (!done.size) throw new AppError("bad_request", "No question in this workbook matched the RFP. It needs a header row with a question column and an answer or response column.");
  return { bytes: Buffer.from(await book.xlsx.writeBuffer()), filled: done.size, unmatched: questions.filter((q) => q.answered && !done.has(q.id)).map((q) => `${q.number} ${q.text.length > 70 ? `${q.text.slice(0, 70).trimEnd()}…` : q.text}`.trim()) };
}
