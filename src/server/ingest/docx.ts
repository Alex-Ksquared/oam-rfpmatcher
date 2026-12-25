import "server-only";
import { DOMParser, type Element as XElement, type Node as XNode } from "@xmldom/xmldom";
import { unzipSync, strFromU8 } from "fflate";
import { mergeRuns, plain } from "@/lib/blocks";
import type { Inline, SourceBlock } from "@/lib/types";
import { unreadable } from "./errors";
import { toRoman } from "./labels";

const MAX_PART = 80 * 1024 * 1024;
const MAX_RATIO = 250;
const PARTS = new Set(["word/document.xml", "word/styles.xml", "word/numbering.xml", "docProps/core.xml"]);

type Style = { name: string; basedOn?: string; outline?: number; bold?: boolean; shaded?: boolean; numId?: string; ilvl?: number };
type Level = { start: number; format: string; text: string; restart?: number; legal: boolean };
type Numbering = { nums: Map<string, { abstractId: string; overrides: Map<number, number> }>; abstracts: Map<string, Level[]> };

const kids = (node: XNode | null | undefined, name?: string): XElement[] => {
  const out: XElement[] = [];
  for (let c = node?.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || (c as XElement).localName === name)) out.push(c as XElement);
  return out;
};
const kid = (node: XNode | null | undefined, name: string) => kids(node, name)[0];
const attr = (el: XElement | undefined, name: string): string | undefined => {
  if (!el) return undefined;
  return el.getAttribute(`w:${name}`) ?? el.getAttribute(name) ?? undefined;
};
const on = (el: XElement | undefined): boolean | undefined => (el ? !/^(0|false|none|off)$/i.test(attr(el, "val") ?? "1") : undefined);
const isShaded = (el: XElement | undefined) => { const fill = attr(el, "fill"); return !!fill && !/^(auto|ffffff)$/i.test(fill); };

export function readDocxParts(bytes: Uint8Array): Map<string, string> {
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!PARTS.has(f.name)) return false;
        total += f.originalSize;
        if (f.originalSize > MAX_PART || total > MAX_PART * 1.5 || (f.originalSize > 5_000_000 && f.originalSize / Math.max(1, f.size) > MAX_RATIO)) throw unreadable("This Word file expands to an unsafe size, so it was not opened.");
        return true;
      },
    });
  } catch (error) {
    if ((error as { code?: unknown }).code === "bad_request") throw error;
    throw unreadable("This Word file is damaged or password-protected. Save a new copy and upload it again.");
  }
  if (!files["word/document.xml"]) throw unreadable("This file is not a readable Word document. Save it as .docx and upload it again.");
  return new Map(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
}

const parseXml = (xml: string) => {
  if (/<!DOCTYPE/i.test(xml.slice(0, 2000))) throw unreadable("This Word file contains markup that is not allowed.");
  return new DOMParser({ onError: (level, message) => { if (level === "fatalError") throw unreadable(`This Word file is damaged: ${String(message).slice(0, 120)}`); } }).parseFromString(xml, "text/xml").documentElement;
};

function readStyles(xml: string | undefined): Map<string, Style> {
  const out = new Map<string, Style>();
  if (!xml) return out;
  for (const el of kids(parseXml(xml), "style")) {
    const pPr = kid(el, "pPr"), numPr = kid(pPr, "numPr"), outline = attr(kid(pPr, "outlineLvl"), "val");
    out.set(attr(el, "styleId") ?? "", {
      name: attr(kid(el, "name"), "val") ?? "", basedOn: attr(kid(el, "basedOn"), "val"), outline: outline === undefined ? undefined : Number(outline),
      bold: on(kid(kid(el, "rPr"), "b")), shaded: isShaded(kid(pPr, "shd")) || undefined,
      numId: attr(kid(numPr, "numId"), "val"), ilvl: numPr ? Number(attr(kid(numPr, "ilvl"), "val") ?? 0) : undefined,
    });
  }
  return out;
}
function resolveStyle(styles: Map<string, Style>, id: string | undefined): Style {
  const merged: Style = { name: "" };
  const seen = new Set<string>();
  for (let cur = id; cur && !seen.has(cur); ) {
    seen.add(cur);
    const s = styles.get(cur);
    if (!s) break;
    merged.name ||= s.name; merged.outline ??= s.outline; merged.bold ??= s.bold; merged.shaded ??= s.shaded;
    if (merged.numId === undefined && s.numId !== undefined) { merged.numId = s.numId; merged.ilvl = s.ilvl; }
    const heading = /^heading (\d)/i.exec(s.name);
    if (heading) merged.outline ??= Number(heading[1]) - 1;
    cur = s.basedOn;
  }
  return merged;
}

function readNumbering(xml: string | undefined): Numbering {
  const out: Numbering = { nums: new Map(), abstracts: new Map() };
  if (!xml) return out;
  const root = parseXml(xml);
  for (const a of kids(root, "abstractNum")) {
    const levels: Level[] = [];
    for (const l of kids(a, "lvl")) {
      const restart = attr(kid(l, "lvlRestart"), "val");
      levels[Number(attr(l, "ilvl"))] = { start: Number(attr(kid(l, "start"), "val") ?? 1), format: attr(kid(l, "numFmt"), "val") ?? "decimal", text: attr(kid(l, "lvlText"), "val") ?? "", restart: restart === undefined ? undefined : Number(restart), legal: on(kid(l, "isLgl")) ?? false };
    }
    out.abstracts.set(attr(a, "abstractNumId") ?? "", levels);
  }
  for (const n of kids(root, "num")) {
    const overrides = new Map<number, number>();
    for (const o of kids(n, "lvlOverride")) { const s = attr(kid(o, "startOverride"), "val"); if (s !== undefined) overrides.set(Number(attr(o, "ilvl")), Number(s)); }
    out.nums.set(attr(n, "numId") ?? "", { abstractId: attr(kid(n, "abstractNumId"), "val") ?? "", overrides });
  }
  return out;
}

const alpha = (n: number) => String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
function formatCounter(n: number, format: string): string {
  switch (format) {
    case "lowerLetter": return alpha(n);
    case "upperLetter": return alpha(n).toUpperCase();
    case "lowerRoman": return toRoman(n);
    case "upperRoman": return toRoman(n).toUpperCase();
    case "decimalZero": return String(n).padStart(2, "0");
    case "none": return "";
    default: return String(n);
  }
}
/** Reproduces the labels Word shows. Lists that share an abstract definition share counters unless a start override applies. */
class Counter {
  private counters = new Map<string, number[]>();
  private started = new Set<string>();
  constructor(private numbering: Numbering) {}
  next(numId: string, ilvl: number): { label: string; bullet: boolean } | null {
    const num = this.numbering.nums.get(numId);
    const levels = num && this.numbering.abstracts.get(num.abstractId);
    const level = levels?.[ilvl];
    if (!num || !levels || !level) return null;
    const counters = this.counters.get(num.abstractId) ?? [];
    this.counters.set(num.abstractId, counters);
    const key = `${numId}:${ilvl}`;
    const override = num.overrides.get(ilvl);
    if (override !== undefined && !this.started.has(key)) counters[ilvl] = override;
    else counters[ilvl] = counters[ilvl] === undefined ? level.start : counters[ilvl]! + 1;
    this.started.add(key);
    for (let i = ilvl + 1; i < 9; i++) if (levels[i]?.restart !== 0) delete counters[i];
    if (level.format === "bullet") return { label: "•", bullet: true };
    const label = level.text.replace(/%(\d)/g, (_, d: string) => {
      const i = Number(d) - 1;
      counters[i] ??= levels[i]?.start ?? 1;
      return formatCounter(counters[i]!, level.legal ? "decimal" : (levels[i]?.format ?? "decimal"));
    });
    return { label: label.trim(), bullet: false };
  }
}

type Para = { runs: Inline[]; style: Style; label?: string; bullet?: boolean; level: number; shaded: boolean; bold: boolean; breaks: number; extra: XElement[] };

export function parseDocx(bytes: Uint8Array): { blocks: SourceBlock[]; warnings: string[]; title?: string } {
  const parts = readDocxParts(bytes);
  const styles = readStyles(parts.get("word/styles.xml"));
  const counter = new Counter(readNumbering(parts.get("word/numbering.xml")));
  const body = kid(parseXml(parts.get("word/document.xml")!), "body");
  const blocks: SourceBlock[] = [];
  const warnings: string[] = [];
  let page = 1, sawBreaks = false, images = 0;
  const push = (b: Omit<SourceBlock, "index">) => { blocks.push({ index: blocks.length, ...b }); };

  function readParagraph(el: XElement): Para {
    const pPr = kid(el, "pPr");
    const styleId = attr(kid(pPr, "pStyle"), "val");
    const style = resolveStyle(styles, styleId);
    const outline = attr(kid(pPr, "outlineLvl"), "val");
    if (outline !== undefined) style.outline = Number(outline);
    const numPr = kid(pPr, "numPr");
    const numId = numPr ? (attr(kid(numPr, "numId"), "val") ?? style.numId) : style.numId;
    const ilvl = Number((numPr && attr(kid(numPr, "ilvl"), "val")) ?? style.ilvl ?? 0);
    const runs: Inline[] = [];
    const extra: XElement[] = [];
    let breaks = 0, fieldDepth = 0, inInstruction = false;
    const walk = (node: XNode) => {
      for (const c of kids(node)) {
        switch (c.localName) {
          case "r": {
            const rPr = kid(c, "rPr");
            if (on(kid(rPr, "vanish"))) break;
            const mark: Partial<Inline> = {};
            if (on(kid(rPr, "b")) ?? style.bold) mark.bold = true;
            if (on(kid(rPr, "i"))) mark.italic = true;
            const u = attr(kid(rPr, "u"), "val");
            if (u && u !== "none") mark.underline = true;
            for (const t of kids(c)) {
              if (t.localName === "fldChar") {
                const type = attr(t, "fldCharType");
                if (type === "begin") { fieldDepth++; inInstruction = true; } else if (type === "separate") inInstruction = false; else if (type === "end") { fieldDepth = Math.max(0, fieldDepth - 1); inInstruction = false; }
              } else if (inInstruction && fieldDepth) continue;
              else if (t.localName === "t") runs.push({ text: t.textContent ?? "", ...mark });
              else if (t.localName === "tab" || t.localName === "ptab") runs.push({ text: "\t", ...mark });
              else if (t.localName === "noBreakHyphen") runs.push({ text: "-", ...mark });
              else if (t.localName === "sym") runs.push({ text: /^f0(6f|a8|71)$/i.test(attr(t, "char") ?? "") ? "☐" : /^f0(fe|52|78)$/i.test(attr(t, "char") ?? "") ? "☒" : "•", ...mark });
              else if (t.localName === "br") { if (attr(t, "type") === "page") breaks++; else if (attr(t, "type") !== "column") runs.push({ text: "\n", ...mark }); }
              else if (t.localName === "lastRenderedPageBreak") { if (!breaks) breaks++; }
              else if (t.localName === "drawing" || t.localName === "pict" || t.localName === "object") collectBoxes(t);
              else if (t.localName === "AlternateContent") collectBoxes(kid(t, "Choice") ?? kid(t, "Fallback") ?? t);
            }
            break;
          }
          case "del": case "moveFrom": case "pPr": case "commentRangeStart": break;
          case "AlternateContent": walk(kid(c, "Choice") ?? kid(c, "Fallback") ?? c); break;
          default: walk(c);
        }
      }
    };
    const collectBoxes = (node: XNode) => {
      const before = extra.length;
      const find = (n: XNode) => { for (const c of kids(n)) if (c.localName === "txbxContent") extra.push(c); else find(c); };
      find(node);
      if (extra.length === before) images++;
    };
    walk(el);
    const cleaned = mergeRuns(runs);
    const content = plain(cleaned);
    const num = content.trim() && numId && numId !== "0" ? counter.next(numId, ilvl) : null;
    const inked = cleaned.filter((r) => r.text.trim());
    return { runs: cleaned, style, level: ilvl, breaks, extra, shaded: isShaded(kid(pPr, "shd")) || !!style.shaded, bold: inked.length > 0 && inked.every((r) => r.bold), ...(num && { label: num.label || undefined, bullet: num.bullet }) };
  }

  function emitParagraph(para: Para, shaded = false) {
    for (let i = 0; i < para.breaks; i++) { page++; sawBreaks = true; push({ kind: "page_break", text: "", page }); }
    const lines = trimRuns(para.runs);
    const text = plain(lines);
    if (text && !/^toc( heading|\s*\d)/i.test(para.style.name)) {
      const heading = para.style.outline !== undefined && para.style.outline < 6;
      const common = { text, page, runs: lines, ...(para.bold && { bold: true }), ...((para.shaded || shaded) && { shaded: true }), ...(para.label && { label: para.label }) };
      if (heading) push({ kind: "heading", level: para.style.outline! + 1, ...common });
      else if (para.label) push({ kind: "list_item", level: para.level, ordered: !para.bullet, ...common });
      else push({ kind: "paragraph", ...common, ...(/^(title|subtitle)$/i.test(para.style.name) && { bold: true }) });
    }
    for (const box of para.extra) walkBody(box);
  }

  function cellText(tc: XElement): { text: string; shaded: boolean; bold: boolean; paras: Para[]; nested: boolean } {
    const paras: Para[] = [];
    const out: string[] = [];
    let nested = false;
    const visit = (node: XNode) => {
      for (const c of kids(node)) {
        if (c.localName === "p") {
          const para = readParagraph(c);
          paras.push(para);
          const text = plain(trimRuns(para.runs));
          if (text) out.push(para.label ? `${para.bullet ? "•" : para.label} ${text}` : text);
          for (const box of para.extra) visit(box);
        } else if (c.localName === "tbl") {
          nested = true;
          out.push(readRows(c).map((r) => `| ${r.map((x) => x.replace(/\n/g, " ")).join(" | ")} |`).join("\n"));
        } else if (c.localName === "sdt") visit(kid(c, "sdtContent") ?? c);
        else if (c.localName === "ins") visit(c);
      }
    };
    visit(tc);
    return { text: out.join("\n"), shaded: isShaded(kid(kid(tc, "tcPr"), "shd")), bold: paras.some((p) => p.bold) && paras.every((p) => p.bold || !plain(p.runs).trim()), paras, nested };
  }
  const cellsOf = (tr: XElement): XElement[] => kids(tr).flatMap((c) => (c.localName === "tc" ? [c] : c.localName === "sdt" ? kids(kid(c, "sdtContent"), "tc") : []));
  const rowsOf = (tbl: XElement): XElement[] => kids(tbl).flatMap((c) => (c.localName === "tr" ? [c] : c.localName === "sdt" ? kids(kid(c, "sdtContent"), "tr") : []));
  function readRows(tbl: XElement): string[][] {
    const rows = rowsOf(tbl).map((tr) => cellsOf(tr).flatMap((tc) => {
      const tcPr = kid(tc, "tcPr"), merge = kid(tcPr, "vMerge");
      const text = merge && attr(merge, "val") !== "restart" ? "" : cellText(tc).text;
      return [text, ...Array.from({ length: Math.max(0, Number(attr(kid(tcPr, "gridSpan"), "val") ?? 1) - 1) }, () => "")];
    }));
    const width = Math.max(0, ...rows.map((r) => r.length));
    return rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  }
  function emitTable(tbl: XElement) {
    const trs = rowsOf(tbl);
    if (trs.length && trs.every((tr) => cellsOf(tr).length === 1)) {
      // Single-column tables are used as shaded boxes around a question or an answer. Read them as body text.
      for (const tr of trs) { const tc = cellsOf(tr)[0]!; walkBody(tc, isShaded(kid(kid(tc, "tcPr"), "shd"))); }
      return;
    }
    const rows = readRows(tbl);
    if (rows.some((r) => r.some((c) => c.trim()))) push({ kind: "table", rows, text: rows.map((r) => r.join(" | ")).join("\n"), page });
  }
  function walkBody(node: XNode | null | undefined, shaded = false) {
    for (const c of kids(node)) {
      if (c.localName === "p") emitParagraph(readParagraph(c), shaded);
      else if (c.localName === "tbl") emitTable(c);
      else if (c.localName === "sdt") {
        const gallery = attr(kid(kid(kid(c, "sdtPr"), "docPartObj"), "docPartGallery"), "val");
        if (!/table of contents/i.test(gallery ?? "")) walkBody(kid(c, "sdtContent"), shaded);
      } else if (c.localName === "ins" || c.localName === "customXml") walkBody(c, shaded);
    }
  }
  walkBody(body);
  if (images) warnings.push(`${images} ${images === 1 ? "image was" : "images were"} skipped. Check the original if an image contains text.`);
  if (!sawBreaks) for (const b of blocks) delete b.page;
  const title = parts.has("docProps/core.xml") ? kid(parseXml(parts.get("docProps/core.xml")!), "title")?.textContent?.trim() : undefined;
  return { blocks, warnings, title: title || undefined };
}

function trimRuns(runs: Inline[]): Inline[] {
  const out = runs.map((r) => ({ ...r, text: r.text.replace(/\u00A0/g, " ") }));
  while (out.length && !out[0]!.text.trim()) out.shift();
  while (out.length && !out.at(-1)!.text.trim()) out.pop();
  if (out[0]) out[0].text = out[0].text.trimStart();
  if (out.length) out.at(-1)!.text = out.at(-1)!.text.trimEnd();
  return out;
}
