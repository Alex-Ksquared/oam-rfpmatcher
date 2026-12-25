import { readFileSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { findDate } from "@/server/ingest/cover";
import { parseDocx } from "@/server/ingest/docx";
import { extractDocument, sniffType } from "@/server/ingest/extract";
import { parseLabel } from "@/server/ingest/labels";
import { rfp } from "../../samples/rfp/source.mjs";
import { wordNumbering } from "../fixtures/documents";

const sample = (ext: string) => readFileSync(`samples/rfp/sample-small-cap-growth-rfp.${ext}`);
const read = (ext: string) => extractDocument(sample(ext), "", `sample.${ext}`, "new_rfp");

describe("labels", () => {
  it.each([
    ["1.1 Text", "1.1", "decimal"], ["2.3(a) Text", "2.3(a)", "compound"], ["IV.7 Text", "IV.7", "decimal"], ["Q12. Text", "Q12", "q"], ["IV. Compliance", "IV", "roman"],
    ["(a) Text", "(a)", "lower"], ["b) Text", "b)", "lower"], ["(ii) Text", "(ii)", "lower_roman"], ["1.10 Text", "1.10", "decimal"], ["Section 3: Fees", "Section 3", "section_word"], ["A. Firm", "A", "upper"],
  ])("%s", (input, number, type) => expect(parseLabel(input).label).toMatchObject({ number, type }));
  it.each(["2024 was strong", "Is the firm independent?", "3.5% of assets", "I am pleased"])("does not number %s", (input) => expect(parseLabel(input).label).toBeNull());
});

describe("sample RFP", () => {
  const expected = rfp.sections.flatMap((s) => s.questions.map((q) => [s.title, q.n.replace(".", ""), q.q, (q as { subs?: string[][] }).subs?.map((x) => x.join(" ")) ?? []]));
  it.each(["docx", "pdf", "txt"])("reads every question from .%s exactly as issued", async (ext) => {
    const r = await read(ext);
    expect(r.questions.map((q) => [q.sectionPath.join(" > "), q.questionNumber, q.questionText, q.subQuestions.map((s) => `${s.label} ${s.text}`)])).toEqual(expected);
    expect(r.questions.filter((q) => q.limits.sentences === 5 || q.limits.words === 250)).toHaveLength(2);
    expect(r.questions.filter((q) => q.templateBlocks.length).map((q) => q.responseType)).toEqual(["table", "table"]);
    expect(r.cover).toMatchObject({ rfpId: "SAMPLE-2027-014", dueDate: "2027-02-26", strategyName: "Small-Cap Opportunities", prospect: rfp.issuer });
    expect(r.warnings.some((w) => w.includes("Instructions to Respondents"))).toBe(true);
  });
  it("keeps page numbers from PDFs", async () => expect((await read("pdf")).questions.at(-1)!.page).toBeGreaterThan(3));
});

describe("Word", () => {
  it("computes the labels Word would show", async () => {
    expect(parseDocx(await wordNumbering()).blocks.map((b) => b.label)).toEqual(["1.", "1.1", "1.2", "(a)", "(b)", "2.", "2.1"]);
  });
  it("rejects a zip bomb", () => {
    const bomb = zipSync({ "word/document.xml": new Uint8Array(90 * 1024 * 1024) });
    expect(() => parseDocx(bomb)).toThrow(/unsafe size/);
  });
  it("rejects DOCTYPE markup", () => expect(() => parseDocx(zipSync({ "word/document.xml": strToU8('<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>') }))).toThrow(/not allowed/));
});

describe("file types", () => {
  it("goes by content", () => expect(sniffType(sample("pdf"), "renamed.docx")).toBe("pdf"));
  it.each([[new Uint8Array(0), /empty/], [Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]), /older \.doc/], [strToU8("MZ binary"), /Upload a Word/], [zipSync({ "xl/workbook.xml": strToU8("<x/>") }), /xlsx/]])("rejects %#", (bytes, message) => expect(() => sniffType(bytes, "book.xlsx")).toThrow(message));
});

it("reads dates", () => expect(["March 14, 2025", "3/31/2025", "14 Mar 2025", "2025-03-14", "Sept. 5, 2025", "soon"].map(findDate)).toEqual(["2025-03-14", "2025-03-31", "2025-03-14", "2025-03-14", "2025-09-05", undefined]));
