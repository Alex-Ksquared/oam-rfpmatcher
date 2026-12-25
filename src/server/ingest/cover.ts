import type { CoverMetadata, SourceBlock } from "@/lib/types";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const iso = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1980 && y < 2100 ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : undefined);

/** Finds the first date in US or ISO form and returns YYYY-MM-DD. */
export function findDate(s: string): string | undefined {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = /\b([A-Z][a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(s);
  const month = (name: string) => MONTHS.findIndex((x) => x.startsWith(name.toLowerCase().slice(0, 3)) && x.startsWith(name.toLowerCase().replace(/sept/, "sep"))) + 1;
  if (m && month(m[1]!)) return iso(+m[3]!, month(m[1]!), +m[2]!);
  m = /\b(\d{1,2})\s+([A-Z][a-z]+)\.?\s+(\d{4})\b/.exec(s);
  if (m && month(m[2]!)) return iso(+m[3]!, month(m[2]!), +m[1]!);
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/.exec(s);
  if (m) return iso(+m[3]! < 100 ? 2000 + +m[3]! : +m[3]!, +m[1]!, +m[2]!);
  return undefined;
}

const FIELDS: [keyof CoverMetadata, RegExp][] = [
  ["rfpId", /^(?:RFP|RFI|DDQ|Solicitation|Search|Reference)\s*(?:ID|No\.?|Number|#|Reference)\s*[:#-]?\s*(.+)$/i],
  ["dueDate", /^(?:(?:Proposal|Response|Submission)s?\s+)?(?:Due(?:\s+Date)?|Deadline|Closing Date|Submission Deadline|Responses? Due)(?:\s*\(.*?\))?\s*[:-]?\s*(.+)$/i],
  ["consultant", /^(?:Investment\s+)?Consultant\s*[:-]\s*(.+)$/i],
  ["prospect", /^(?:Prepared for|Submitted to|Issued by|Issuer|Client|Prospect|Plan Sponsor|On behalf of|Organization)\s*[:-]\s*(.+)$/i],
  ["contact", /^(?:Submission Contact|Contact(?: Person)?|RFP Coordinator|Procurement Contact)\s*[:-]\s*(.+)$/i],
  ["strategyName", /^(?:Strategy|Product|Proposed (?:Strategy|Product)|Mandate)(?: Name)?\s*[:-]\s*(.+)$/i],
  ["asOfDate", /^(?:Information\s+)?(?:As of(?: Date)?|Submission Date|Submitted(?: on)?|Date (?:Completed|Submitted)|Date)\s*[:-]?\s*(.+)$/i],
];
const ORG = /\b(?:Retirement System|Pension (?:Fund|Plan|Board)|Foundation|Endowment|University|Investment Board|Teachers|Employees'?|Trust|Consult(?:ing|ants)|Advisors|Annuity (?:and|&) Benefit Fund|Board of Trustees)\b/;

/** Reads title, prospect, ids and dates from the text before the first question. */
export function detectCover(blocks: SourceBlock[], until: number, docTitle?: string): CoverMetadata {
  const cover: CoverMetadata = {};
  const pairs: string[] = [];
  const early = blocks.filter((b) => b.index < Math.max(until, 1) && b.kind !== "page_break").slice(0, 60);
  for (const b of early) {
    if (b.kind === "table") for (const r of b.rows!) { const cells = r.filter((c) => c.trim()); if (cells.length === 2) pairs.push(`${cells[0]!.replace(/:\s*$/, "")}: ${cells[1]}`); }
    else pairs.push(...b.text.split("\n"));
  }
  for (const line of pairs) {
    for (const [field, pattern] of FIELDS) {
      const m = pattern.exec(line.trim());
      if (!m || cover[field]) continue;
      const value = m[1]!.trim();
      if (field === "dueDate" || field === "asOfDate") { const d = findDate(value); if (d) cover[field] = d; }
      else if (value.length < 200) (cover as Record<string, string>)[field] = value;
      break;
    }
  }
  const titled = early.filter((b) => b.kind !== "table" && b.text.length < 220);
  const naming = /\b(?:request for (?:proposals?|information)|due diligence questionnaire|questionnaire|RFP|RFI|DDQ)\b/i;
  const title = titled.find((b) => (b.kind === "heading" || b.bold) && naming.test(b.text)) ?? titled.find((b) => naming.test(b.text) && b.text.length < 160 && !/[.?]$/.test(b.text)) ?? titled.find((b) => b.kind === "heading" || b.bold);
  cover.title = title?.text.replace(/\s*\n\s*/g, " ") ?? docTitle;
  cover.prospect ??= titled.find((b) => b !== title && ORG.test(b.text) && b.text.length < 110 && !/[.:?]/.test(b.text))?.text;
  const all = `${cover.title ?? ""} ${early.slice(0, 12).map((b) => b.text).join(" ")}`;
  cover.docType = /due diligence questionnaire|\bDDQ\b/i.test(all) ? "ddq" : /request for information|\bRFI\b/i.test(all) ? "rfi" : "rfp_response";
  return Object.fromEntries(Object.entries(cover).filter(([, v]) => v)) as CoverMetadata;
}
