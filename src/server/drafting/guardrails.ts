import { blocksToText, mergeRuns } from "@/lib/blocks";
import type { Block, Inline } from "@/lib/types";
import { formatDate, VERIFY_PATTERN, verifyMarker } from "@/lib/verify";
import { request, stripDirections } from "./sentences";
import { figuresTrusted, type DraftContext, type DraftFact, type DraftMatch } from "./context";

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?";
const NUMBER = "\\d[\\d,]*(?:\\.\\d+)?";
const WORD_NUMBER = "(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:-(?:one|two|three|four|five|six|seven|eight|nine))?";
const COUNTED = "(?:full-time )?(?:employees|people|staff|professionals|investment professionals|analysts|portfolio managers|traders|clients|client accounts|accounts|relationships|mandates|holdings|positions|stocks|securities|companies|names|offices|years of (?:industry |investment )?experience|shareholders|owners)";
/** Anything a reader could rely on as a stated figure. Rule and section numbers such as "Section 28(e)" are not figures. */
const FIGURE = new RegExp(
  [
    `(?:US)?[$€£]\\s?${NUMBER}(?:\\s*(?:to|-|–|and)\\s*[$€£]?${NUMBER})?\\s*(?:thousand|million|billion|trillion|mm|bn|[KMB])?\\b`,
    `${NUMBER}\\s*(?:million|billion|trillion)\\b(?:\\s+(?:US )?dollars)?`,
    `[-+]?${NUMBER}(?:\\s*(?:to|-|–)\\s*${NUMBER})?\\s*(?:%|percent\\b|per cent\\b|basis points\\b|bps\\b)`,
    `\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}`,
    `\\b${MONTH}\\s+\\d{4}`,
    `\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b`,
    `\\b\\d{4}-\\d{2}-\\d{2}\\b`,
    `(?<=\\b(?:in|since|from|until|by|during|founded|established|registered)\\s)(?:19|20)\\d{2}\\b`,
    `\\b(?:Q[1-4]\\s+)?(?:19|20)\\d{2}(?=\\s+(?:calendar|fiscal))`,
    `\\b(?:(?:approximately|about|roughly|over|more than|nearly)\\s+)?(?:${NUMBER}|${WORD_NUMBER})(?:\\s*(?:to|-|–|and)\\s*(?:${NUMBER}|${WORD_NUMBER}))?(?=\\s+${COUNTED}\\b)`,
  ].join("|"),
  "giu",
);
const NOT_A_NAME = /\b(?:Oberweis|Asset|Management|Chief|Officer|Portfolio|Manager|Director|Research|Senior|Compliance|Investment|Small|Micro|Cap|Global|International|Opportunities|Hong|Kong|United|Kingdom|Firm|Form|Code|Ethics|Growth|Equity|Committee|Board|Risk|Trading|Head|Analyst|The|Our|This|Each|Any|Section|Rule|Act|Lead|Operating|Financial|Information|Security|Partner|President|Team|Business|Continuity|Aperture|SEC|GIPS|Russell|MSCI)\b/;
const TITLE = "(?:(?:Lead |Senior |Co-)?Portfolio Manager|Chief [A-Z]\\w+(?: [A-Z]\\w+)? ?Officer|CEO|CIO|CCO|CFO|COO|President|Director of \\w+|Head of \\w+|(?:Senior )?(?:Research )?Analyst|Managing Director|Head Trader)";
const PERSON = "[A-Z][a-z]+(?: [A-Z]\\.)?(?: [A-Z][a-z']+){1,2}(?:, CFA)?";
const PERSON_PATTERNS = [
  new RegExp(`(${PERSON})(?=,? (?:is |serves as |acts as |\\()?(?:the |our |a )?(?:Firm's )?${TITLE})`, "g"),
  new RegExp(`(?<=${TITLE},? (?:is )?)(${PERSON})`, "g"),
];

type Topic = { test: RegExp; label: string; factKey?: string };
const TOPICS: Topic[] = [
  { test: /\bstrategy(?:'s)? (?:assets|AUM)|\b(?:assets|AUM) (?:in|of|for) (?:the |this )?(?:\w[\w-]* ){0,3}strategy/i, label: "strategy AUM as of latest quarter-end", factKey: "strategy_aum" },
  { test: /\b(?:AUM|assets under management|firm assets|total assets|client assets)\b/i, label: "firm AUM as of latest quarter-end", factKey: "firm_aum" },
  { test: /\binvestment professionals\b/i, label: "number of investment professionals", factKey: "investment_professionals" },
  { test: /\b(?:employees|headcount|staff|people)\b/i, label: "total employees", factKey: "total_employees" },
  { test: /\b(?:own(?:s|ed|er\w*)?|equity (?:stake|interest)|shareholders?)\b/i, label: "ownership details from Form ADV Schedule A", factKey: "ownership_structure" },
  { test: /\bregist(?:er|ration)\w*\b/i, label: "SEC registration date", factKey: "sec_registration_date" },
  { test: /\b(?:fees?|basis points|bps|breakpoints?)\b/i, label: "current fee schedule", factKey: "standard_fee_schedule" },
  { test: /\b(?:insurance|coverage|bond|liability|policy limit)\b/i, label: "current insurance coverage limits" },
  { test: /\b(?:return\w*|outperform\w*|underperform\w*|composite|annuali[sz]ed|net of fees|gross of fees)\b/i, label: "performance figures from the current GIPS Report" },
  { test: /\bturnover\b/i, label: "current portfolio turnover" },
  { test: /\b(?:capacity|close)\b/i, label: "current strategy capacity" },
  { test: /\bcash\b/i, label: "current cash range" },
  { test: /\b(?:holdings|positions|stocks|securities|names)\b/i, label: "current number of holdings and position limits" },
  { test: /\b(?:sector|industry|country|weight\w*)\b/i, label: "current portfolio limits" },
  { test: /\b(?:clients|accounts|relationships|mandates)\b/i, label: "current client and account counts" },
  { test: /\bForm ADV\b/i, label: "Form ADV filing date" },
  { test: /\b(?:tested|test|exercise)\b/i, label: "date of the most recent test" },
  { test: /\b(?:founded|established|founding|history)\b/i, label: "founding date" },
  { test: /\bexperience\b/i, label: "years of experience" },
  { test: /\bminimum\b/i, label: "current account minimum" },
];

const normalizeFigure = (s: string) => s.toLowerCase().replace(/(?:approximately|about|roughly|over|more than|nearly)\s+/g, "").replace(/percent|per cent/g, "%").replace(/million|mm\b/g, "m").replace(/billion|bn\b/g, "b").replace(/[\s,]/g, "").replace(/[–]|to/g, "-");
const collect = (text: string): string[] => [...text.replace(VERIFY_PATTERN, " ").matchAll(FIGURE)].map((m) => normalizeFigure(m[0]));

export type GuardInput = { matches: DraftMatch[]; facts: DraftFact[]; questionText: string; prospect: string; clientNames: string[]; strategyId?: string | null; /** What a bare placeholder most likely stands for, from the question. */ fallback?: string };
export type GuardResult = { blocks: Block[]; factsUsed: DraftFact[]; /** Plain sentences for the reviewer about what was changed. */ notes: string[] };

/**
 * Last check on every draft, whoever wrote it. Replaces placeholder text, any figure or named person that no approved
 * source supports, and any past client's name. A verified firm fact fills the gap where one exists.
 */
export function applyGuardrails(blocks: Block[], input: GuardInput): GuardResult {
  const verified = input.facts.filter((f) => f.verified);
  const trusted = input.matches.filter(figuresTrusted);
  const trustedText = [input.questionText, ...verified.map((f) => `${f.value} ${formatFact(f)} ${f.asOfDate ? formatDate(f.asOfDate, "long") : ""}`), ...trusted.map((m) => blocksToText(m.blocks))].join("\n");
  const allowed = new Set(collect(trustedText));
  const disclosable = verified.filter((f) => f.forDisclosure).map((f) => f.value).join(" ");
  const banned = [...new Set(input.clientNames.map((n) => n.trim()).filter((n) => n.length > 3 && n.toLowerCase() !== input.prospect.trim().toLowerCase() && !/oberweis/i.test(n) && !disclosable.includes(n)))].sort((a, b) => b.length - a.length);
  const factsUsed = new Map<string, DraftFact>();
  let figures = 0, people = 0, clients = 0;

  const findFact = (key: string | undefined): DraftFact | undefined => {
    if (!key) return undefined;
    if (key === "strategy_aum") return verified.find((f) => f.key.startsWith("strategy_aum") && f.strategyId === input.strategyId);
    return verified.find((f) => f.key === key && (!f.strategyId || f.strategyId === input.strategyId));
  };
  const sourceNote = (figure: string): string => {
    const from = input.matches.find((m) => collect(blocksToText(m.blocks)).includes(normalizeFigure(figure)));
    return from ? `; see Match #${from.rank}` : "";
  };
  const topicFor = (context: string, at: number, header?: string): Topic | undefined => {
    if (header) { const byHeader = TOPICS.find((k) => k.test.test(header)); if (byHeader) return byHeader; }
    // The nearest words before the figure decide what it measures, then the rest of the sentence.
    const from = Math.max(context.lastIndexOf(". ", at - 1) + 1, 0), stop = context.indexOf(". ", at);
    const sentence = context.slice(from, stop < 0 ? undefined : stop);
    return TOPICS.find((k) => k.test.test(context.slice(Math.max(from, at - 45), Math.min(at + 45, stop < 0 ? Infinity : stop)))) ?? TOPICS.find((k) => k.test.test(sentence));
  };

  /** `context` is the surrounding text and `offset` is where `s` starts inside it. */
  const guard = (s: string, context: string, offset: number, header?: string): string => {
    let text = s;
    for (const name of banned) {
      const pattern = new RegExp(`(?:the )?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:'s)?`, "gi");
      text = text.replace(pattern, (hit) => { clients++; return /'s$/.test(hit) ? "the client's" : "the client"; });
    }
    // Leave existing markers alone; rewrite seeded placeholders so they say what is needed.
    const pieces: string[] = [];
    let last = 0;
    for (const m of text.matchAll(VERIFY_PATTERN)) {
      pieces.push(clean(text.slice(last, m.index), last), /EXAMPLE/i.test(m[0]) || /^\[VERIFY\]$/i.test(m[0]) ? placeholder(m.index) : m[0]);
      last = m.index + m[0].length;
    }
    pieces.push(clean(text.slice(last), last));
    return pieces.join("");

    function placeholder(at: number): string {
      const topic = topicFor(context, offset + at, header);
      const fact = findFact(topic?.factKey);
      if (fact) { factsUsed.set(fact.id, fact); return formatFact(fact); }
      figures++;
      const named = /(?:^|[.;\]]\s+)([^.;:\]]{3,120}):\s*$/.exec(context.slice(0, offset + at))?.[1];
      return verifyMarker(named && !header ? named.charAt(0).toLowerCase() + named.slice(1) : (topic?.label ?? (header ? header.toLowerCase() : (input.fallback ?? "current value"))));
    }
    function clean(piece: string, start: number): string {
      let out = piece.replace(FIGURE, (figure, ...args) => {
        const at = args.find((a): a is number => typeof a === "number") ?? 0;
        if (allowed.has(normalizeFigure(figure)) || !/\p{N}|[a-z]/iu.test(figure)) return figure;
        const isDate = /\b(?:19|20)\d{2}\b/.test(figure) && !/[$%]/.test(figure);
        const topic = topicFor(context, offset + start + at, header);
        const fact = findFact(topic?.factKey);
        if (fact && isDate && fact.asOfDate) { factsUsed.set(fact.id, fact); return formatDate(fact.asOfDate, "long"); }
        if (fact && !isDate) { factsUsed.set(fact.id, fact); return formatFact(fact); }
        figures++;
        const lead = /^\s+/.exec(figure)?.[0] ?? "";
        return lead + verifyMarker((isDate ? (/\bas of\b/i.test(context.slice(Math.max(0, offset + start + at - 12), offset + start + at)) ? "latest quarter-end date" : (topic && /date/.test(topic.label) ? topic.label : "current date")) : (topic?.label ?? describe(figure))) + sourceNote(figure));
      });
      for (const pattern of PERSON_PATTERNS) {
        out = out.replace(pattern, (name) => {
          if (NOT_A_NAME.test(name) || trustedText.includes(name)) return name;
          people++;
          return verifyMarker("name of the current role holder");
        });
      }
      return out;
    }
  };

  const guardRuns = (runs: Inline[]): Inline[] => {
    const context = runs.map((r) => r.text).join("");
    let offset = 0;
    return mergeRuns(runs.map((r) => { const next = { ...r, text: guard(r.text, context, offset) }; offset += r.text.length; return next; }));
  };
  const { blocks: source, directions } = stripDirections(blocks, verifyMarker(input.fallback ?? "answer"));
  const out = (source.length ? source : [{ type: "paragraph" as const, runs: [{ text: verifyMarker(input.fallback ?? "answer") }] }]).map((b): Block => {
    if (b.type === "paragraph") return { ...b, runs: tidy(guardRuns(b.runs)) };
    if (b.type === "list") return { ...b, items: b.items.map((i) => ({ ...i, runs: tidy(guardRuns(i.runs)) })) };
    const head = b.header ? b.rows[0]! : [];
    return { ...b, rows: b.rows.map((row, r) => row.map((cell, c) => {
      if (b.header && r === 0) return guard(cell, cell, 0);
      if (c > 0 && /^[-(]?[$€£]?\s?\d[\d,.]*\s?%?\)?$/.test(cell.trim()) && !allowed.has(normalizeFigure(cell)) && !trustedText.includes(cell.trim())) { figures++; return verifyMarker(cellLabel(head[c], row[0])); }
      if (/\bname\b/i.test(head[c] ?? "") && new RegExp(`^${PERSON}$`).test(cell.trim()) && !NOT_A_NAME.test(cell) && !trustedText.includes(cell.trim())) { people++; return verifyMarker("team member name"); }
      if (/^\s*\[EXAMPLE \/ VERIFY\]\s*$/i.test(cell)) { figures++; return verifyMarker(cellLabel(head[c], c > 0 ? row[0] : undefined)); }
      return guard(cell, [b.caption, row[0], head[c], cell].filter(Boolean).join(" "), [b.caption, row[0], head[c]].filter(Boolean).join(" ").length + 1, head[c] || undefined);
    })) };
  });
  const notes = [
    directions.length > 0 && `Note in the source answer: ${[...new Set(directions)].join(" ")}`,
    figures && `${figures} ${figures === 1 ? "figure needs" : "figures need"} confirmation because no approved, current source supports ${figures === 1 ? "it" : "them"}.`,
    people && `${people} staff ${people === 1 ? "name was" : "names were"} replaced with a marker.`,
    clients && `${clients} ${clients === 1 ? "reference" : "references"} to another client ${clients === 1 ? "was" : "were"} removed.`,
  ].filter((n): n is string => !!n);
  return { blocks: out, factsUsed: [...factsUsed.values()], notes };
}

const cellLabel = (header?: string, row?: string) => [header?.toLowerCase().replace(/^aum\b/, "AUM").replace(/\busd\b/, "USD"), row && !/EXAMPLE/.test(row) ? `for ${row.toLowerCase()}` : ""].filter(Boolean).join(" ") || "current value";
const describe = (figure: string) => (/[$€£]|million|billion/i.test(figure) ? "current dollar amount" : /%|percent|bps|basis/i.test(figure) ? "current percentage" : "current count");

/** Collapses markers that repeat the same need side by side, for example a range whose ends were both replaced. */
function tidy(runs: Inline[]): Inline[] {
  const squeeze = (s: string) => s.replace(/(\[VERIFY: ([^\];]+)[^\]]*\])(?:\s*(?:,|and|to|-|–|or)?\s*\[VERIFY: \2[^\]]*\])+/g, "$1").replace(/\ba \[VERIFY: (?=[aeiou])/g, "an [VERIFY: ");
  return runs.map((r) => ({ ...r, text: squeeze(r.text) }));
}

export function formatFact(f: Pick<DraftFact, "value" | "unit">): string {
  const value = f.value.trim(), unit = f.unit?.trim() ?? "";
  const money = /^USD (thousands?|millions?|billions?)$/i.exec(unit);
  if (money && /^[\d,.]+$/.test(value)) return `$${value} ${money[1]!.toLowerCase().replace(/s$/, "")}`;
  if (/^%/.test(unit) && /^[\d,.]+$/.test(value)) return `${value}%${unit.slice(1)}`;
  return value;
}

export const guardInputFrom = (c: DraftContext, strategyId: string | null): GuardInput => ({ matches: c.matches, facts: c.facts, questionText: [c.question.questionText, ...c.question.subQuestions.map((s) => s.text), c.question.instructions ?? ""].join(" "), prospect: c.prospect, clientNames: c.clientNames, strategyId, fallback: request(c.question.questionText) });
