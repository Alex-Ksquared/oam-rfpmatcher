// Rebuilds samples/rfp/*.docx, .pdf and .txt from samples/rfp/source.mjs.
// Usage: CHROMIUM_PATH=/path/to/chromium node scripts/build-samples.mjs
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { chromium } from "playwright-core";
import { rfp } from "../samples/rfp/source.mjs";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../samples/rfp");
const base = path.join(out, "sample-small-cap-growth-rfp");
const running = `${rfp.issuer} | RFP ${rfp.cover[0][1]}`;

// ── Plain text ──
const txt = [rfp.title, rfp.issuer, rfp.notice, ...rfp.cover.map(([k, v]) => `${k}: ${v}`), "Instructions to Respondents", ...rfp.instructions];
for (const s of rfp.sections) {
  txt.push(s.title);
  for (const q of s.questions) {
    txt.push(`${q.n} ${q.q}`);
    for (const [l, t] of q.subs ?? []) txt.push(`${l} ${t}`);
    if (q.note) txt.push(q.note);
    if (q.table) txt.push([q.table[0], q.table[0].map(() => "---"), ...q.table.slice(1)].map((r) => `| ${r.join(" | ")} |`).join("\n"));
  }
}
await writeFile(`${base}.txt`, `${txt.join("\n\n")}\n`);

// ── Word ──
const para = (text, o = {}) => new Paragraph({ spacing: { after: 120, ...o.spacing }, ...o.p, children: [new TextRun({ text, ...o.run })] });
const line = { style: BorderStyle.SINGLE, size: 4, color: "A0A0A0" };
const table = (rows) => new Table({
  width: { size: 100, type: WidthType.PERCENTAGE },
  borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
  rows: rows.map((r, i) => new TableRow({ tableHeader: i === 0, children: r.map((c) => new TableCell({ margins: { top: 60, bottom: 60, left: 90, right: 90 }, ...(i === 0 && { shading: { type: ShadingType.CLEAR, fill: "E7E9ED" } }), children: [new Paragraph({ children: [new TextRun({ text: c, bold: i === 0, size: 19 })] })] })) })),
});
const body = [
  para(rfp.title, { p: { heading: HeadingLevel.TITLE, alignment: AlignmentType.LEFT }, spacing: { before: 1800, after: 240 } }),
  para(rfp.issuer, { run: { size: 28 } }),
  para(rfp.notice, { run: { italics: true } }),
  ...rfp.cover.map(([k, v]) => new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: `${k}: `, bold: true }), new TextRun(v)] })),
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun("Instructions to Respondents")] }),
  ...rfp.instructions.map((t) => para(t)),
];
for (const s of rfp.sections) {
  body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, children: [new TextRun(s.title)] }));
  for (const q of s.questions) {
    body.push(para(`${q.n} ${q.q}`, { p: { keepNext: !!(q.table || q.subs || q.note) } }));
    for (const [l, t] of q.subs ?? []) body.push(para(`${l} ${t}`, { p: { indent: { left: 540 } } }));
    if (q.note) body.push(para(q.note, { run: { italics: true } }));
    if (q.table) body.push(table(q.table), para(""));
  }
}
const doc = new Document({
  title: rfp.title, creator: rfp.issuer, description: rfp.notice,
  styles: { default: { document: { run: { font: "Calibri", size: 22 } }, heading1: { run: { font: "Calibri", size: 28, bold: true, color: "2B3A55" }, paragraph: { spacing: { before: 320, after: 140 } } }, title: { run: { font: "Calibri", size: 44, bold: true } } } },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 } } },
    headers: { default: new Header({ children: [para(running, { run: { size: 17, color: "666666" } })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ size: 17, children: ["Page ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES] })] })] }) },
    children: body,
  }],
});
await writeFile(`${base}.docx`, await Packer.toBuffer(doc));

// ── PDF ──
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const html = `<!doctype html><meta charset="utf-8"><title>${esc(rfp.title)}</title><style>
body{font:11pt/1.4 "Liberation Sans",Arial,sans-serif;color:#222;margin:0}h1{font-size:23pt;line-height:1.2;margin:150pt 0 14pt}h2{font-size:14.5pt;color:#2b3a55;margin:20pt 0 8pt;break-after:avoid}
p{margin:0 0 7pt;orphans:3;widows:3}.issuer{font-size:14.5pt}.sub{padding-left:22pt}.note{font-style:italic}.keep{break-after:avoid}.new{break-before:page}
table{border-collapse:collapse;width:100%;margin:3pt 0 12pt;font-size:9.5pt;break-inside:avoid}td,th{border:.75pt solid #999;padding:4pt 6pt;text-align:left;height:12pt}th{background:#e7e9ed}</style>
<h1>${esc(rfp.title)}</h1><p class="issuer">${esc(rfp.issuer)}</p><p class="note">${esc(rfp.notice)}</p>${rfp.cover.map(([k, v]) => `<p><b>${k}:</b> ${esc(v)}</p>`).join("")}
<h2 class="new">Instructions to Respondents</h2>${rfp.instructions.map((t) => `<p>${esc(t)}</p>`).join("")}
${rfp.sections.map((s) => `<h2>${esc(s.title)}</h2>${s.questions.map((q) => `<p class="${q.table || q.subs || q.note ? "keep" : ""}">${esc(`${q.n} ${q.q}`)}</p>${(q.subs ?? []).map(([l, t]) => `<p class="sub">${l} ${esc(t)}</p>`).join("")}${q.note ? `<p class="note">${esc(q.note)}</p>` : ""}${q.table ? `<table>${q.table.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join("")}</tr>`).join("")}</table>` : ""}`).join("")}`).join("")}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage();
await page.setContent(html);
const strip = (inner) => `<div style="font:8pt Arial;color:#666;width:100%;padding:0 1in;display:flex;justify-content:space-between">${inner}</div>`;
await page.pdf({ path: `${base}.pdf`, format: "Letter", margin: { top: "1in", bottom: "0.9in", left: "1in", right: "1in" }, printBackground: true, tagged: true, displayHeaderFooter: true, headerTemplate: strip(`<span>${esc(running)}</span>`), footerTemplate: strip('<span></span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>') });
await browser.close();
console.log(`Wrote ${rfp.sections.reduce((n, s) => n + s.questions.length, 0)} questions to ${out}`);
