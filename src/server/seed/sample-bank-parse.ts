import { CATEGORIES, type Category, type ComplianceStatus, type DocumentType, type Role } from "@/lib/types";

export type SamplePair = { section: string; category: Category; number: string; question: string; answer: string; status: ComplianceStatus; owner: Role | null; asOfDate: string; firmWide: boolean };
export type SampleDocument = { title: string; prospect: string; strategy: string; docType: DocumentType; asOfDate: string; pairs: SamplePair[] };

const isoDaysAgo = (days: number, now: Date) => new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
/** "2025-03-31", or "-25" for 25 days before today. */
const resolveDate = (value: string, now: Date) => (/^-\d+$/.test(value) ? isoDaysAgo(Number(value.slice(1)), now) : value);
const category = (value: string): Category => {
  const found = CATEGORIES.find((c) => c === value.trim());
  if (!found) throw new Error(`Unknown category in sample bank: ${value}`);
  return found;
};

/** Reads the sample format described in samples/bank/README.md. */
export function parseSampleDocument(source: string, now = new Date()): SampleDocument {
  const [, front = "", body = ""] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replace(/\r\n/g, "\n")) ?? [];
  const meta = Object.fromEntries(front.split("\n").map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  const asOfDate = resolveDate(meta.asOf!, now);
  const pairs: SamplePair[] = [];
  for (const chunk of body.split(/^## /m).slice(1)) {
    const [heading = "", ...items] = chunk.split(/^### /m);
    const [section = "", sectionCategory = "Other"] = heading.trim().split(" | ");
    for (const item of items) {
      const [first = "", ...lines] = item.split("\n");
      const [, number = "", question = ""] = /^(\S+)\s+(.*)$/.exec(first.trim())!;
      const options = /^\{(.*)\}$/.exec(lines[0]?.trim() ?? "")?.[1];
      const attrs = Object.fromEntries((options ?? "").split(";").map((o) => o.trim().split("=")).map(([k = "", v = "true"]) => [k, v]));
      pairs.push({
        section: section.trim(), number, question, answer: lines.slice(options ? 1 : 0).join("\n").trim(),
        category: category(attrs.category ?? sectionCategory), status: (attrs.status as ComplianceStatus | undefined) ?? "Approved", owner: (attrs.owner as Role | undefined) ?? null,
        asOfDate: attrs.asOf ? resolveDate(attrs.asOf, now) : asOfDate, firmWide: attrs.firmwide === "true",
      });
    }
  }
  return { title: meta.title!, prospect: meta.prospect!, strategy: meta.strategy!, docType: meta.docType as DocumentType, asOfDate, pairs };
}
