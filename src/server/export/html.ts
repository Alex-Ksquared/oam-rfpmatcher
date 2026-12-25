import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { listLabels } from "@/lib/blocks";
import type { Block, Inline } from "@/lib/types";
import { splitMarkers, reviewLine, tableLayout } from "./layout";
import { logoImage } from "./logo";
import { FIRM, internalOf, type ExportModel, type ExportQuestion } from "./model";

const SANS = /arial|helvetica|calibri|aptos|inter|segoe|verdana|tahoma|gill|futura|avenir|franklin|sans/i;
const FACES = {
  serif: { family: "OAM Serif", dir: "source-serif-4", base: "source-serif-4" },
  sans: { family: "OAM Sans", dir: "inter", base: "inter" },
} as const;
const fontCache = new Map<string, string>();
/** Bundled fonts are embedded as data URLs, so output is the same on every host. */
function fontFaces(kind: keyof typeof FACES): string {
  const { family, dir, base } = FACES[kind];
  const cached = fontCache.get(kind);
  if (cached) return cached;
  const css = (["latin", "latin-ext"] as const).flatMap((subset) => (["normal", "italic"] as const).map((style) => {
    const data = readFileSync(path.join(process.cwd(), "node_modules/@fontsource-variable", dir, "files", `${base}-${subset}-wght-${style}.woff2`)).toString("base64");
    const range = subset === "latin"
      ? "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
      : "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0,U+2C60-2C7F";
    return `@font-face{font-family:"${family}";font-style:${style};font-weight:200 900;src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`;
  })).join("\n");
  fontCache.set(kind, css);
  return css;
}

export const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const cssString = (s: string): string => `"${s.replace(/[\\"<>\n\r]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const color = (s: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(s) ? s : fallback);

export type TocEntry = { id: string; title: string; level: 1 | 2 };
/** Every heading that appears in the bookmarks, in document order. */
export function tocEntries(model: ExportModel): TocEntry[] {
  return [
    ...(model.executiveSummary ? [{ id: "summary", title: "Executive summary", level: 1 as const }] : []),
    ...model.sections.flatMap((s) => [{ id: s.id, title: s.title, level: 1 as const }, ...s.groups.filter((g) => g.heading).map((g) => ({ id: g.id, title: g.heading!, level: 2 as const }))]),
    ...model.appendices.map((a) => ({ id: a.id, title: `${a.label}: ${a.title}`, level: 1 as const })),
    { id: "certification", title: "Certification", level: 1 },
  ];
}

export function renderHtml(model: ExportModel, pages: Map<string, number>): string {
  const { cover, letter, brand, options, certification } = model;
  const internal = model.mode === "internal";
  const primary = color(brand.primary, "#1F2A44"), accent = color(brand.accent, "#8C8279");
  const bodyKind = SANS.test(brand.bodyFont) ? "sans" : "serif", headKind = SANS.test(brand.headingFont) ? "sans" : "serif";
  const text = (s: string) => splitMarkers(s).map((p) => (p.marker && internal ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join("").replace(/\n/g, "<br>");
  const runs = (rs: Inline[]) => rs.map((r) => {
    let out = text(r.text);
    if (r.underline) out = `<u>${out}</u>`;
    if (r.italic) out = `<em>${out}</em>`;
    if (r.bold) out = `<strong>${out}</strong>`;
    return out;
  }).join("");
  const blocks = (bs: Block[]): string => bs.map((b) => {
    if (b.type === "paragraph") return `<p>${runs(b.runs)}</p>`;
    if (b.type === "list") {
      const labels = listLabels(b);
      return `<ul class="list">${b.items.map((item, i) => `<li style="margin-left:${item.level * 1.5}em"><span class="label">${esc(labels[i]!)}</span><span class="item">${runs(item.runs)}</span></li>`).join("")}</ul>`;
    }
    const { numeric, shares } = tableLayout(b);
    const cells = (row: string[], tag: "th" | "td") => row.map((c, i) => `<${tag}${tag === "th" ? ' scope="col"' : ""}${numeric[i] ? ' class="num"' : ""}>${text(c)}</${tag}>`).join("");
    const long = b.rows.length > 14;
    return `<table class="data${long ? " long" : ""}">${b.caption ? `<caption>${text(b.caption)}</caption>` : ""}<colgroup>${shares.map((s) => `<col style="width:${(s * 100).toFixed(2)}%">`).join("")}</colgroup>${b.header ? `<thead><tr>${cells(b.rows[0]!, "th")}</tr></thead>` : ""}<tbody>${b.rows.slice(b.header ? 1 : 0).map((r) => `<tr>${cells(r, "td")}</tr>`).join("")}</tbody></table>`;
  }).join("\n");

  const question = (q: ExportQuestion): string => {
    const r = internalOf(q);
    const [first, ...rest] = q.text.split("\n");
    const header = `<div class="q">${q.number ? `<span class="qn">${esc(q.number)}</span> ` : ""}${esc(first ?? "")}${rest.map((l) => `<br>${esc(l)}`).join("")}${q.subQuestions.map((s) => `<div class="sub">${esc(s)}</div>`).join("")}</div>`;
    const note = r ? `<div class="note"><div>${reviewLine(r).map((s) => `<span>${esc(s)}</span>`).join("")}${r.openComments ? `<span>${r.openComments} open ${r.openComments === 1 ? "comment" : "comments"}</span>` : ""}</div>${r.notes ? `<div>Notes: ${esc(r.notes)}</div>` : ""}</div>` : "";
    return `<section class="question">${header}<div class="answer">${blocks(q.answer)}</div>${note}</section>`;
  };

  const logo = logoImage(brand.logo);
  const size = logo?.fit(220, 70);
  const wordmark = logo ? `<img src="${logo.dataUrl}" width="${size!.width}" height="${size!.height}" alt="${esc(FIRM)}">` : `<div class="mark">Oberweis<span>Asset Management</span></div>`;
  const row = (label: string, value: string) => `<div><dt>${label}</dt><dd>${text(value)}</dd></div>`;
  const contact = [cover.contact.name, cover.contact.title, cover.contact.address, cover.contact.phone, cover.contact.email].filter(Boolean);
  const field = (label: string, value: string) => `<div class="sign"><div class="line">${value ? text(value) : "&nbsp;"}</div><div class="cap">${label}</div></div>`;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">
<title>${esc(`${cover.title}: Response to Request for Proposal`)}</title>
<style>
${fontFaces("serif")}
${bodyKind === "sans" || headKind === "sans" ? fontFaces("sans") : ""}
@page {
  size: Letter; margin: ${options.marginInches}in ${options.marginInches}in 0.9in ${options.marginInches}in;
  @top-left { content: ${cssString(`${FIRM} | ${clip(cover.title, 50)} | ${internal ? "Internal review" : "Confidential"}`)}; width: 100%; text-align: left; vertical-align: bottom; padding-bottom: 5pt; margin-bottom: 20pt; border-bottom: 0.5pt solid ${accent}; font: 400 8.5pt "${FACES[bodyKind].family}"; color: #5b6472; }
  @bottom-left { content: "Confidential"; vertical-align: top; padding-top: 14pt; font: 400 8.5pt "${FACES[bodyKind].family}"; color: #5b6472; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); vertical-align: top; padding-top: 14pt; font: 400 8.5pt "${FACES[bodyKind].family}"; color: #5b6472; }
}
@page :first { @top-left { content: none; border: 0 } @bottom-left { content: none } @bottom-right { content: none } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 400 10.5pt/1.4 "${FACES[bodyKind].family}", serif; color: #1d2433; orphans: 3; widows: 3; overflow-wrap: break-word; }
p { margin: 0 0 6pt; }
strong, .q, th { font-weight: 650; }
h1, h2, .front { font-family: "${FACES[headKind].family}", serif; color: ${primary}; break-after: avoid; break-inside: avoid; line-height: 1.2; text-wrap: balance; }
h1, .front { font-size: 16pt; font-weight: 650; margin: 0 0 11pt; }
h2 { font-size: 12pt; font-weight: 650; margin: 15pt 0 7pt; }
.break { break-before: page; }
.flow { margin-top: 24pt; }
mark { background: #ffe94d; color: inherit; }
.cover { height: ${(11 - options.marginInches - 0.9 - 0.02).toFixed(2)}in; display: flex; flex-direction: column; }
.mark { font: 650 23pt/1.05 "${FACES[headKind].family}", serif; color: ${primary}; }
.mark span { display: block; font-size: 11.5pt; font-weight: 400; color: #5b6472; margin-top: 3pt; }
.cover .main { flex: 1; display: flex; flex-direction: column; justify-content: center; padding-bottom: 0.4in; }
.cover .kind { font-size: 13pt; color: #5b6472; margin-bottom: 9pt; }
.cover .title { font: 650 ${cover.title.length > 90 ? 20 : cover.title.length > 50 ? 24 : 29}pt/1.15 "${FACES[headKind].family}", serif; color: ${primary}; padding-bottom: 17pt; border-bottom: 1.5pt solid ${accent}; margin-bottom: 17pt; text-wrap: balance; }
dl { margin: 0; } dl div { display: flex; margin-bottom: 4pt; } dt { width: 1.25in; flex: none; color: #5b6472; } dd { margin: 0; }
.cover .contact { font-size: 9.5pt; line-height: 1.45; } .cover .contact div:first-child { font-weight: 650; }
.cover .conf { margin-top: 15pt; font-size: 9pt; font-style: italic; color: #5b6472; }
.cover .warn { margin-top: 6pt; font-size: 9pt; font-weight: 650; color: #a92a22; }
.toc { list-style: none; margin: 0; padding: 0; }
.toc li { margin: 5pt 0; break-inside: avoid; } .toc li.l2 { margin: 2pt 0 2pt 16pt; font-size: 9.5pt; color: #5b6472; }
.toc a { display: flex; align-items: baseline; color: inherit; text-decoration: none; } .toc .t { max-width: 88%; }
.toc .dots { flex: 1; margin: 0 5pt; border-bottom: 1pt dotted #a5abb6; } .toc .n { font-variant-numeric: tabular-nums; }
.question { margin: 0 0 13pt; }
.q { background: #f1f2f4; border-left: 3pt solid ${accent}; padding: 5pt 8pt 5pt 9pt; margin-bottom: 7pt; color: ${primary}; line-height: 1.32; break-inside: avoid; break-after: avoid; }
.qn { margin-right: 4pt; font-variant-numeric: tabular-nums; } .q .sub { font-weight: 400; margin-top: 2pt; }
.answer > :first-child { break-before: avoid; }
.list { list-style: none; margin: 0 0 6pt; padding: 0; } .list li { display: flex; margin-bottom: 2.5pt; padding-left: 5pt; } .list .label { flex: none; min-width: 1.4em; font-variant-numeric: tabular-nums; } .list .item { flex: 1; min-width: 0; }
table.data { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 3pt 0 9pt; font-size: 9.5pt; line-height: 1.3; break-inside: avoid; } table.data.long { break-inside: auto; }
.data caption { text-align: left; font-weight: 650; padding-bottom: 3pt; break-after: avoid; }
.data thead { display: table-header-group; } .data tr { break-inside: avoid; }
.data th, .data td { border: 0.5pt solid #c9cdd4; padding: 3pt 5pt; text-align: left; vertical-align: top; } .data th { background: #e6e8ec; vertical-align: bottom; }
.data .num { text-align: right; font-variant-numeric: tabular-nums; }
.note { background: #fff8e1; color: #5c4a12; font-size: 8.5pt; line-height: 1.35; padding: 4pt 7pt; margin-top: 5pt; break-inside: avoid; } .note span:not(:last-child) { margin-right: 13pt; } .note span { display: inline-block; }
.letter .date { margin-bottom: 20pt; } .letter .sal { margin: 15pt 0 9pt; } .letter .close { break-inside: avoid; margin-top: 12pt; } .letter .rule { width: 45%; border-top: 0.5pt solid #7a8190; margin: 36pt 0 4pt; }
.sign { width: 60%; margin-top: 20pt; break-inside: avoid; } .sign .line { border-bottom: 0.5pt solid #7a8190; padding-bottom: 2pt; } .sign .cap { font-size: 9pt; color: #5b6472; margin-top: 2pt; }
</style></head><body>
<div class="cover">${wordmark}
  <div class="main"><div class="kind">Response to Request for Proposal</div><div class="title">${esc(cover.title)}</div>
  <dl>${cover.rfpId ? row("RFP ID:", cover.rfpId) : ""}${cover.preparedFor ? row("Prepared for:", cover.preparedFor) : ""}${row("Strategy:", cover.strategy)}${row("Submitted by:", cover.submittedBy)}${row("Date:", cover.dateLong)}</dl></div>
  <div class="contact">${contact.map((c) => `<div>${text(c)}</div>`).join("")}</div>
  <div class="conf">${esc(cover.confidentiality)}</div>
  ${internal ? `<div class="warn">Internal review copy. Contains match scores and review notes. Do not send to the prospect.</div>` : ""}
</div>
<div class="letter break"><div class="date">${esc(letter.date)}</div>${letter.addressee.map((l) => `<div>${text(l)}</div>`).join("")}<p class="sal">${text(letter.salutation)}</p>${blocks(letter.body)}
  <div class="close">Sincerely,<div class="rule"></div><div>${text(letter.signerName)}</div><div>${text(letter.signerTitle)}</div><div>${FIRM}</div></div></div>
${model.executiveSummary ? `<h1 class="break" id="summary">Executive summary</h1>${blocks(model.executiveSummary)}` : ""}
<div class="front break">Table of contents</div>
<ul class="toc">${tocEntries(model).map((e) => `<li class="l${e.level}"><a href="#${e.id}"><span class="t">${esc(e.title)}</span><span class="dots"></span><span class="n">${pages.get(e.id) ?? "00"}</span></a></li>`).join("")}</ul>
${model.sections.map((s, i) => `<h1 class="${options.sectionPageBreaks || i === 0 ? "break" : "flow"}" id="${s.id}">${esc(s.title)}</h1>${s.groups.map((g) => `${g.heading ? `<h2 id="${g.id}">${esc(g.heading)}</h2>` : ""}${(g.questions as ExportQuestion[]).map(question).join("\n")}`).join("\n")}`).join("\n")}
${model.appendices.map((a) => `<h1 class="break" id="${a.id}">${esc(`${a.label}: ${a.title}`)}</h1>${blocks(a.blocks)}`).join("\n")}
<h1 class="break" id="certification">Certification</h1>${blocks(certification.statement)}${field("Signature", "")}${field("Name", certification.name)}${field("Title", certification.title)}${field("Date", "")}
</body></html>`;
}
