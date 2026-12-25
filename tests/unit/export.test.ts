import ExcelJS from "exceljs";
import JSZip from "jszip";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { p } from "@/lib/blocks";
import { renderDocx } from "@/server/export/docx";
import { exportFilename, todayInChicago } from "@/server/export/filename";
import { tableLayout } from "@/server/export/layout";
import { buildExportModel } from "@/server/export/model";
import { renderPdf } from "@/server/export/pdf";
import { fillTemplate } from "@/server/export/template";
import { renderXlsx, splitForRows, wrappedLines } from "@/server/export/xlsx";
import { fixture, question } from "./export-fixture";

const model = (mode: "client" | "internal", f = fixture()) => buildExportModel(f, { mode, appendices: ["disclosures", "attachments"], date: "2026-12-24" });
const LEAKS = ["SECRET-SOURCE", "SECRET-NOTE", "87%", "No strong match", "Riley Reviewer", "Needs SME"];
async function zipText(bytes: Buffer) {
  const zip = await JSZip.loadAsync(bytes);
  return (await Promise.all(Object.values(zip.files).filter((f) => /\.(xml|rels)$/.test(f.name)).map((f) => f.async("string")))).join("\n");
}
async function pdfText(bytes: Buffer) {
  const task = getDocument({ data: new Uint8Array(bytes) });
  const doc = await task.promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
  const outline = (await doc.getOutline()) ?? [];
  await task.destroy();
  return { text, outline };
}

describe("filename", () => {
  it("follows the pattern and strips unsafe characters", () => {
    expect(exportFilename({ prospect: "Lakefront Teachers’ Pension & Relief/Fund", strategy: "Small-Cap Opportunities", date: "2026-12-24", mode: "client", format: "docx" })).toBe("OAM_RFP_Response_Lakefront-Teachers-Pension-and-Relief-Fund_Small-Cap-Opportunities_2026-12-24_ClientReady.docx");
    expect(exportFilename({ prospect: "../..", strategy: "", date: "2026-12-24", mode: "internal", format: "pdf" })).toBe("OAM_RFP_Response_Prospect_Strategy_2026-12-24_Internal.pdf");
  });
  it("dates files in Chicago", () => expect(todayInChicago(new Date("2026-12-25T03:00:00Z"))).toBe("2026-12-24"));
});

describe("client-ready content", () => {
  it("drops review data in the model itself", () => {
    const text = JSON.stringify(model("client"));
    for (const leak of LEAKS) expect(text).not.toContain(leak);
    expect(JSON.stringify(model("internal"))).toContain("SECRET-SOURCE");
  });
  it("removes match references from markers that survive an override", () => {
    const f = fixture();
    const answered = f.questions.find((q) => q.answer)!;
    answered.answer!.blocks = [p("Capacity is limited [VERIFY: confirm this applies; adapted from Match #1] and [VERIFY: total from SECRET-SOURCE Consultant DDQ].")];
    const client = JSON.stringify(model("client", f));
    expect(client).toContain("[VERIFY: confirm this applies]");
    expect(client).not.toMatch(/Match #|SECRET-SOURCE/);
    expect(JSON.stringify(model("internal", f))).toContain("adapted from Match #1");
  });
  it("keeps every printed question number exactly", () => {
    const numbers = (mode: "client" | "internal") => model(mode).sections.flatMap((s) => s.groups.flatMap((g) => g.questions.map((q) => q.number)));
    expect(numbers("client")).toEqual(numbers("internal"));
    expect(numbers("client")).toEqual(expect.arrayContaining(["1.10", "2.3(a)"]));
  });
});

describe("files", () => {
  it("keeps review data out of the client Word file and in the internal one", async () => {
    const [client, internal] = await Promise.all([renderDocx(model("client")).then(zipText), renderDocx(model("internal")).then(zipText)]);
    for (const leak of LEAKS) expect(client).not.toContain(leak);
    expect(client).not.toMatch(/w:highlight|Response pending/);
    expect(internal).toContain("SECRET-SOURCE");
    expect(internal).toContain("Response pending");
    expect(client).toMatch(/w:tblHeader/);
    expect(client).toMatch(/NUMPAGES/);
    expect(client).toContain("&lt;script&gt;");
  });
  it("keeps review data out of the client workbook, and question numbers stay text", async () => {
    const [client, internal] = await Promise.all([renderXlsx(model("client")), renderXlsx(model("internal"))]);
    const text = await zipText(client);
    for (const leak of LEAKS) expect(text).not.toContain(leak);
    const [c, i] = [new ExcelJS.Workbook(), new ExcelJS.Workbook()];
    await Promise.all([c.xlsx.load(client as never), i.xlsx.load(internal as never)]);
    expect(i.worksheets.length).toBeGreaterThan(c.worksheets.length);
    const found: unknown[] = [];
    c.eachSheet((s) => s.eachRow((r) => r.eachCell((cell) => { if (cell.text === "1.10") found.push(cell.value); })));
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((v) => v === "1.10")).toBe(true);
  });
  it("prints a tagged PDF with bookmarks and no review data", async () => {
    const { text, outline } = await pdfText(await renderPdf(model("client")));
    for (const leak of LEAKS) expect(text).not.toContain(leak);
    expect(text).toContain("<script>alert(1)</script>");
    expect(outline.length).toBeGreaterThan(3);
  }, 60_000);
  it("splits long answers across rows without losing words", () => {
    const text = Array.from({ length: 1500 }, (_, i) => `word${i}`).join(" ");
    const parts = splitForRows(text, 80);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join(" ").split(/\s+/)).toEqual(text.split(" "));
    expect(wrappedLines("a\nb\nc", 80)).toBe(3);
  });
});

describe("table layout", () => {
  it("keeps short words whole beside long columns", () => {
    const long = "[VERIFY: accounts gained for 2024, from the client list]";
    const { shares } = tableLayout({ type: "table", header: true, rows: [["Year", "Accounts gained", "Assets gained", "Accounts lost", "Assets lost"], ["2024", long, long, long, long]] });
    expect(shares[0]).toBeGreaterThan(0.09);
    expect(shares.reduce((a, b) => a + b)).toBeCloseTo(1);
  });
});

describe("prospect workbook", () => {
  it("fills the answer column, leaves the rest alone and reports what it could not place", async () => {
    const f = fixture([question({ number: "1.10", text: "Describe the investment process.", blocks: [p("Bottom-up research.")] }), question({ number: "9", text: "Not in the workbook at all.", blocks: [p("Orphan.")] })]);
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Questionnaire");
    sheet.addRows([["No.", "Question", "Manager response"], ["1.10", "Describe the investment process.", null], ["7", "Unrelated request from the prospect", "Leave me"]]);
    const result = await fillTemplate(Buffer.from(await book.xlsx.writeBuffer()), model("client", f));
    expect(result).toMatchObject({ filled: 1, unmatched: ["9 Not in the workbook at all."] });
    const out = new ExcelJS.Workbook();
    await out.xlsx.load(result.bytes as never);
    expect(out.worksheets[0]!.getCell("C2").text).toBe("Bottom-up research.");
    expect(out.worksheets[0]!.getCell("C3").text).toBe("Leave me");
  });
  it("refuses a workbook with nothing to match", async () => {
    const book = new ExcelJS.Workbook();
    book.addWorksheet("x").addRow(["hello"]);
    await expect(fillTemplate(Buffer.from(await book.xlsx.writeBuffer()), model("client"))).rejects.toThrow(/No question/);
  });
});
