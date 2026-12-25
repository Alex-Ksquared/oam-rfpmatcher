import { describe, expect, it } from "vitest";
import { blocksToText } from "@/lib/blocks";
import { classifyCategory } from "@/server/ingest/classify";
import { extractDocument } from "@/server/ingest/extract";
import { parseText } from "@/server/ingest/plain-text";
import { reconcile } from "@/server/ingest/refine";
import { detectStructure } from "@/server/ingest/structure";
import { DECIMAL_TEXT, ilpaAnswered, ilpaBlank, Q_TEXT, shadedResponse, wordNumbering } from "../fixtures/documents";

const fromText = (text: string, kind: "bank" | "new_rfp") => detectStructure(parseText(text).blocks, kind);

describe("decimal format", () => {
  const { questions } = fromText(DECIMAL_TEXT, "new_rfp");
  it("keeps numbers and sections", () => {
    expect(questions.map((q) => q.questionNumber)).toEqual(["1.1", "1.2", "1.3", "1.10", "2.1", "2.3(a)", "2.3(b)"]);
    expect(questions.map((q) => q.sectionPath[0])).toEqual([...Array(4).fill("1.0 Firm Information"), ...Array(3).fill("2.0 Investment Process")]);
  });
  it("reads yes/no, sub-questions and character limits", () => {
    expect(questions[1]!.responseType).toBe("yes_no");
    expect(questions[2]!.subQuestions).toEqual([{ label: "(a)", text: "By client type" }, { label: "(b)", text: "By region" }]);
    expect(questions[4]!.limits).toEqual({ chars: 1500 });
  });
});

it("reads Q12 style with A: answers", () => {
  const { questions } = fromText(Q_TEXT, "bank");
  expect(questions.map((q) => q.questionNumber)).toEqual(["Q1", "Q2", "Q12"]);
  expect(questions[1]!.answerBlocks.map((b) => b.type)).toEqual(["paragraph", "paragraph", "list"]);
  expect(blocksToText(questions[2]!.answerBlocks)).toContain("Are there exceptions? None in the period.");
});

describe("ILPA tables", () => {
  it("reads a blank questionnaire", async () => {
    const { questions } = await extractDocument(await ilpaBlank(), "", "ddq.docx", "new_rfp");
    expect(questions.map((q) => [q.questionNumber, q.sectionPath[0]])).toEqual([["1.1", "1.0 Firm Information"], ["1.2", "1.0 Firm Information"], ["1.10", "1.0 Firm Information"], ["2.1", "2.0 Investment Strategy"]]);
    expect(questions[3]!.limits).toEqual({ words: 100 });
    expect(questions[2]!.responseType).toBe("table");
  });
  it("reads answers from the adjacent column", async () => {
    const { questions, cover } = await extractDocument(await ilpaAnswered(), "", "ddq.docx", "bank");
    expect(questions.map((q) => blocksToText(q.answerBlocks))).toEqual(["Example Manager, LLC (sample)", "Yes.\n\nThe firm files Form ADV each year."]);
    expect(cover.docType).toBe("ddq");
  });
});

it("keeps lists, tables and emphasis inside answers of a completed response", async () => {
  const { questions, cover, warnings } = await extractDocument(await shadedResponse(), "", "response.docx", "bank");
  expect(questions.map((q) => [q.sectionPath[0], q.questionNumber])).toEqual([["A. Investment Process", "1"], ["A. Investment Process", "2"], ["B. Risk", "1"]]);
  expect(blocksToText(questions[0]!.answerBlocks)).toMatch(/three reasons[\s\S]*better idea[\s\S]*continuous/);
  expect(questions[0]!.answerBlocks.at(-1)).toMatchObject({ type: "paragraph", runs: [{}, { text: "continuous", bold: true }, {}] });
  expect(questions[1]!.answerBlocks[0]).toEqual({ type: "table", header: true, rows: [["Function", "People"], ["Research", "[EXAMPLE / VERIFY]"]] });
  expect(blocksToText(questions[2]!.answerBlocks)).toContain("Why weekly?");
  expect(cover).toMatchObject({ prospect: "Sample County Pension Fund", asOfDate: "2025-03-14" });
  expect(warnings.join(" ")).toContain("Certification");
});

it("uses real Word numbering", async () => {
  const { questions } = await extractDocument(await wordNumbering(), "", "x.docx", "new_rfp");
  expect(questions.map((q) => [q.sectionPath[0], q.questionNumber, q.subQuestions.length])).toEqual([["1. Organization", "1.1", 0], ["1. Organization", "1.2", 2], ["2. Risk", "2.1", 0]]);
});

describe("reconciling Claude output", () => {
  const { blocks } = parseText("1. Describe the firm.\n\n2. Describe risk.\n\nTell us about fees");
  const rules = detectStructure(blocks, "new_rfp");
  const item = (question_block: number, question_number: string, question_text: string) => ({ section_path: [], question_number, question_text, sub_questions: [], question_block, last_block: question_block, answer_blocks: [], instructions: null, response_type: "narrative" as const, category: "Other" as const });
  const r = reconcile(blocks, rules, [item(0, "1", "Describe the firm."), item(1, "7", "Describe risk."), item(1, "3", "Invented question?"), item(2, "", "Tell us about fees")], "new_rfp");
  it("confirms, rejects invented text or numbers, and flags additions", () => {
    expect(r.questions.map((q) => q.questionText)).toEqual(["Describe the firm.", expect.stringContaining("Describe risk."), "Tell us about fees"]);
    expect(r.questions[1]!.flags).toContain("Not confirmed by Claude");
    expect(r.questions[0]!.confidence).toBeGreaterThan(rules.questions[0]!.confidence);
    expect(r.warnings.join(" ")).toContain("2 items suggested by Claude were rejected");
  });
});

it.each([["Describe your proxy voting policy.", "Proxy Voting"], ["What is your fee schedule?", "Fees & Terms"], ["Describe your sell discipline.", "Investment Process & Research"], ["Do you claim GIPS compliance?", "Performance & GIPS"], ["Describe your disaster recovery plan.", "IT, Cybersecurity & Business Continuity"]])("classifies %s", (q, c) => expect(classifyCategory(q)).toBe(c));
