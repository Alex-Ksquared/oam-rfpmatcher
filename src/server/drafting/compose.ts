import { blocksToCountableText, blocksToText, isEmpty, p, plain } from "@/lib/blocks";
import { limitStatus } from "@/lib/limits";
import { countSentences, countWords, normalizeText } from "@/lib/text";
import type { Block, Limits, TableBlock } from "@/lib/types";
import { formatDate, verifyMarker } from "@/lib/verify";
import { conceptsIn, contentStems } from "@/server/matching/concepts";
import { FIRM_CONTEXT, figuresTrusted, usable, type DraftContext, type DraftMatch } from "./context";
import { formatFact } from "./guardrails";
import { request, splitSentences, stripDirections } from "./sentences";

/** Demo AI: assembles a draft from approved text without a language model. Output goes through the same guardrails as Claude's. */
export type Composed = { blocks: Block[]; used: Map<string, string>; notes: string[] };

/** A slightly lower match written for this strategy, with approved current text, beats a closer one that needs adapting. */
const fitness = (m: DraftMatch) => m.scorePct - (m.relation === "different" ? 12 : 0) - (figuresTrusted(m) ? 0 : 5);
const TABLE_INTRO = /\b(?:shown|summarized|listed|provided|set out) (?:below|in the (?:following )?table)|table below|following table/i;

const YES_NO = /^(?:does|do|is|are|has|have|can|will|would|did)\b/i;

const topicName = (s: string) => conceptsIn(s)[0]?.name;

export function compose(ctx: DraftContext): Composed {
  const { question } = ctx;
  const used = new Map<string, string>();
  const notes: string[] = [], directions = new Map<string, string[]>();
  const matches = ctx.matches.filter(usable).sort((a, b) => fitness(b) - fitness(a)).map(clean);
  const best = matches[0];
  const seen = new Set<string>();
  const adapted = (m: DraftMatch, blocks: Block[]) => (m.relation === "different" ? renameStrategy(blocks, m.strategyName, ctx.strategyName) : blocks);

  const template = question.templateBlocks.find((b): b is TableBlock => b.type === "table");
  let blocks: Block[];
  if (question.subQuestions.length) blocks = bySubQuestion();
  else if (best) blocks = [...(template ? [] : factOpener(ctx)), ...fromBest(best)];
  else blocks = fresh(ctx, notes);

  if (template) {
    const sourceTable = matches.flatMap((m) => m.blocks.map((b) => ({ m, b }))).find((x): x is { m: DraftMatch; b: TableBlock } => x.b.type === "table" && overlap(x.b, template));
    if (sourceTable) used.set(sourceTable.m.pairId, used.get(sourceTable.m.pairId) ?? "Table values");
    const asOf = /\b(?:as of|quarter-end|year-end)\b/i.test(question.questionText) ? `, as of ${verifyMarker("latest quarter-end date")}` : "";
    const intro = p(`The requested information is provided in the table below${asOf}.`);
    const prose = blocks.filter((b) => b.type !== "table" && !(b.type === "paragraph" && TABLE_INTRO.test(blocksToText([b]))));
    const lead = [...factOpener(ctx), ...prose, intro];
    blocks = [...lead, fillTemplate(template, sourceTable?.b)];
  }
  if (question.responseType === "attachment" && !/attach/i.test(blocksToText(blocks))) blocks.push(p(verifyMarker("attach the requested document and reference it here")));
  if (best && best.relation === "different") {
    blocks = appendToFirst(blocks, verifyMarker(`confirm this applies to ${ctx.strategyName}; adapted from Match #${best.rank}`));
    notes.push(`Match #${best.rank} was written for ${best.strategyName}. Confirm every statement holds for ${ctx.strategyName}.`);
  }
  // The prospect asked yes or no, so the answer has to say which.
  if (best && YES_NO.test(question.questionText.trim()) && !/^(?:yes|no)\b|Yes or No/i.test(blocksToText(blocks).trim())) blocks = prependToFirst(blocks, verifyMarker("Yes or No"));
  const cited = ctx.matches.filter((m) => used.has(m.pairId)).flatMap((m) => directions.get(m.pairId) ?? []);
  if (cited.length) notes.push(`Note in the source answer: ${[...new Set(cited)].join(" ")}`);
  return { blocks: fitLimits(blocks, question.limits), used, notes };

  function clean(m: DraftMatch): DraftMatch {
    const out = stripDirections(m.blocks, "");
    directions.set(m.pairId, out.directions);
    return { ...m, blocks: out.blocks };
  }

  function fromBest(m: DraftMatch): Block[] {
    used.set(m.pairId, "Main source for the answer");
    if (!m.blocks.length) return [p(verifyMarker(request(question.questionText)))];
    const out = adapted(m, focus(m));
    remember(out);
    const said = splitSentences(blocksToText([...factOpener(ctx), ...out]).replace(/\|/g, " ")).map((s) => new Set(contentStems(s)));
    for (const gap of m.gaps.slice(0, 3)) {
      // The match list judges the past question; the answer itself, or a figure added from Firm Facts, may already cover the point.
      const need = contentStems(gap);
      if (need.length && said.some((s) => need.filter((x) => s.has(x)).length / need.length >= 0.6)) continue;
      const extra = findFor(gap, matches.filter((x) => x !== m), true);
      if (extra) { out.push(p(extra.sentences.join(" "))); used.set(extra.match.pairId, `Added material on ${gap}`); }
      else out.push(p(verifyMarker(`past answers do not cover this part: ${gap.replace(/^\(\w+\)\s*/, "")}`)));
    }
    return out;
  }

  /** Drops paragraphs that answer some other part of a broad historical question. */
  function focus(m: DraftMatch): Block[] {
    const want = new Set(conceptsIn(question.questionText).map((k) => k.id)), stems = new Set(contentStems(question.questionText));
    if (m.blocks.length < 3 || !want.size) return m.blocks;
    const old = conceptsIn(m.questionText).filter((k) => !want.has(k.id)).map((k) => k.id);
    if (!old.length) return m.blocks;
    const kept = m.blocks.filter((b, i) => {
      if (i === 0) return true;
      const text = blocksToText([b]), ids = conceptsIn(text).map((k) => k.id);
      return ids.some((id) => want.has(id)) || !ids.some((id) => old.includes(id)) || contentStems(text).filter((s) => stems.has(s)).length > 3;
    });
    return kept.length ? kept : m.blocks;
  }

  function bySubQuestion(): Block[] {
    const lead = question.subQuestions.reduce((s, sub) => s.replace(sub.text, " ").replace(sub.label, " "), question.questionText).trim();
    const out: Block[] = [];
    if (best && !TABLE_INTRO.test(blocksToText(best.blocks.slice(0, 1)))) {
      // Open with the direct answer to the lead question, then take the parts in the prospect's order.
      let opening = splitSentences(adapted(best, best.blocks).filter((b) => b.type === "paragraph").slice(0, 1).map((b) => blocksToText([b])).join(" ")).slice(0, 2);
      // "Risk is managed at three levels:" needs its list, or a different opening.
      const after = adapted(best, best.blocks)[1];
      const list = opening.at(-1)?.endsWith(":") && after?.type === "list" ? after : null;
      if (opening.at(-1)?.endsWith(":") && !list) opening = opening.slice(0, -1);
      if (opening.length && (conceptsIn(lead).length || contentStems(lead).length)) { out.push(p(opening.join(" "))); opening.forEach((s) => seen.add(normalizeText(s))); used.set(best.pairId, "Opening and main content"); if (list) out.push(list); }
    } else if (!best) out.push(...fresh({ ...ctx, question: { ...question, questionText: lead || question.questionText, subQuestions: [] } }, notes).slice(0, 1));
    for (const sub of question.subQuestions) {
      // A match can be weak for the whole question and still answer one part of it directly.
      const found = findFor(sub.text, matches) ?? findFor(sub.text, ctx.matches.filter((m) => m.scorePct >= 45 && !usable(m)).map(clean), true);
      if (found) { out.push(p(`${sub.label} ${found.sentences.join(" ")}`)); if (!used.has(found.match.pairId)) used.set(found.match.pairId, `Part ${sub.label}`); }
      else out.push(p(`${sub.label} ${verifyMarker(`response on ${request(sub.text)}`)}`));
    }
    return out;
  }

  function findFor(text: string, pool: DraftMatch[], strict = false): { match: DraftMatch; sentences: string[] } | null {
    const ids = new Set(conceptsIn(text).map((k) => k.id)), stems = new Set(contentStems(text));
    let top: { match: DraftMatch; sentences: string[]; score: number } | null = null;
    for (const match of pool) {
      for (const block of adapted(match, match.blocks)) {
        if (block.type === "table") continue;
        const sentences = (block.type === "list" ? block.items.map((i) => plain(i.runs)) : splitSentences(blocksToText([block]))).map((s) => (/[.!?\]]$/.test(s) ? s : `${s}.`));
        const scored = sentences.map((s) => (seen.has(normalizeText(s)) || TABLE_INTRO.test(s) ? -1 : relevance(s, ids, stems)));
        const peak = Math.max(...scored);
        const at = scored.indexOf(peak);
        // Sharing a topic is not enough to answer a specific point; the sentence has to use its words.
        const words = new Set(contentStems(sentences[at] ?? ""));
        if (peak < 0.34 || (strict && [...stems].filter((s) => words.has(s)).length < stems.size / 2)) continue;
        const picked = sentences.filter((_, i) => i === at || (Math.abs(i - at) <= 1 && scored[i]! >= 0.2));
        const score = peak + match.scorePct / 1000;
        if (!top || score > top.score) top = { match, sentences: picked, score };
      }
    }
    top?.sentences.forEach((s) => seen.add(normalizeText(s)));
    return top;
  }
  function remember(bs: Block[]) { for (const s of splitSentences(blocksToText(bs))) seen.add(normalizeText(s)); }
}

function relevance(sentence: string, ids: Set<string>, stems: Set<string>): number {
  const found = new Set(contentStems(sentence)), sentenceIds = conceptsIn(sentence).map((k) => k.id);
  const lexical = stems.size ? [...stems].filter((s) => found.has(s)).length / Math.min(stems.size, 6) : 0;
  const topical = ids.size ? sentenceIds.filter((id) => ids.has(id)).length / ids.size : 0;
  return ids.size ? 0.55 * Math.min(1, topical) + 0.65 * Math.min(1, lexical) : lexical;
}

/** No match at or above 60%: a short draft from verified firm context, with everything else marked. */
function fresh(ctx: DraftContext, notes: string[]): Block[] {
  const { question } = ctx;
  const topic = topicName(question.questionText);
  notes.push("No strong prior match. This draft uses only firm facts and strategy context, so the marked content has to be written by a subject-matter expert.");
  const relevant = factsFor(ctx).filter((f) => f.verified);
  const sentences = splitSentences(question.questionText);
  const asks = sentences.length > 1 ? sentences : [question.questionText];
  const first = question.questionText.trim();
  const lead = /^(?:does|do|is|are|has|have|can|will|would|did)\b/i.test(first)
    ? verifyMarker(request(asks[0]!))
    : /^(?:what|how|who|when|where|why|which|in what|at what)\b/i.test(first) ? verifyMarker(`answer to: ${asks[0]!.replace(/[?.]+$/, "")}`) : verifyMarker(request(asks[0]!));
  // Contact details and similar requests need the detail itself, not a paragraph about the Firm.
  if (/^(?:state|list|attach|identify)\b/i.test(first) && !topic) return [p(lead)];
  const context = topic && /process|philosophy|research|ESG|climate|artificial|exclusion/i.test(`${topic} ${question.questionText}`) ? `${FIRM_CONTEXT.identity} ${FIRM_CONTEXT.process}` : FIRM_CONTEXT.identity;
  return [
    p(lead),
    p([context, ...relevant.map((f) => `${f.label}: ${f.value}.`)].join(" ")),
    ...asks.slice(1, 4).map((s) => p(verifyMarker(request(s)))),
  ];
}

/** Opens with the number the prospect asked for, from Firm Facts when it is verified. */
function factOpener(ctx: DraftContext): Block[] {
  const q = ctx.question.questionText, ids = new Set(conceptsIn(q).map((k) => k.id));
  const value = (key: string, what: string) => { const f = ctx.facts.find((x) => x.key === key && x.verified); return f ? formatFact(f) : verifyMarker(what); };
  if (ids.has("headcount") && /\bhow many|total (?:number|employees)|number of (?:employees|staff)/i.test(q)) return [p(`Oberweis Asset Management employs ${value("total_employees", "total employees")} people, of whom ${value("investment_professionals", "number of investment professionals")} are investment professionals.`)];
  if (/\blegal name\b/i.test(q)) return [p(`The Firm's legal name is ${value("firm_legal_name", "firm legal name")}. Its headquarters address is ${value("headquarters", "headquarters address")}.`)];
  if (/^(?:what|which|identify|state)\b.{0,30}\bbenchmark\b/i.test(q)) return [p(`The benchmark for ${ctx.strategyName} is ${verifyMarker("strategy benchmark")}.`)];
  if ((ids.has("aum_firm") || ids.has("aum_strategy")) && /\b(?:total |firm(?:'s|-wide)? )+(?:firm )?(?:assets|AUM)/i.test(q)) {
    const fact = ctx.facts.find((f) => f.key === "firm_aum" && f.verified);
    return [p(`Oberweis Asset Management managed ${value("firm_aum", "firm AUM as of latest quarter-end")} in total assets as of ${fact?.asOfDate ? formatDate(fact.asOfDate, "long") : verifyMarker("latest quarter-end date")}.`)];
  }
  return [];
}

const FACT_TOPICS: Record<string, RegExp> = {
  firm_identity: /^(?:firm_legal_name|headquarters|offices)$/, aum_firm: /^firm_aum$/, aum_strategy: /^strategy_aum/, headcount: /^(?:total_employees|investment_professionals)$/, ownership: /^ownership/,
  gips: /^gips/, regulatory: /^sec_reg/, fees: /fee/, client_base: /client/, references: /client/, firm_history: /^(?:firm_legal_name|sec_reg)/,
};
export function factsFor(ctx: Pick<DraftContext, "facts" | "question">) {
  const ids = conceptsIn([ctx.question.questionText, ...ctx.question.subQuestions.map((s) => s.text)].join(" ")).map((k) => k.id);
  return ctx.facts.filter((f) => ids.some((id) => FACT_TOPICS[id]?.test(f.key)));
}

export function renameStrategy(blocks: Block[], from: string, to: string): Block[] {
  if (!from || from === to || /firm-?wide|unassigned/i.test(from)) return blocks;
  const names = [from, ...(/ Opportunities$/.test(from) ? [] : [`${from} Growth`])].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`\\b(?:${names.map((n) => n.replace(/[-\s]+/g, "[-\\s]")).join("|")})\\b(?= (?:strategy|portfolio|product|composite|team|mandate))`, "gi");
  const swap = (s: string) => s.replace(pattern, to);
  return blocks.map((b) => (b.type === "paragraph" ? { ...b, runs: b.runs.map((r) => ({ ...r, text: swap(r.text) })) } : b.type === "list" ? { ...b, items: b.items.map((i) => ({ ...i, runs: i.runs.map((r) => ({ ...r, text: swap(r.text) })) })) } : { ...b, rows: b.rows.map((r) => r.map(swap)) }));
}

function prependToFirst(blocks: Block[], marker: string): Block[] {
  const i = blocks.findIndex((b) => b.type === "paragraph");
  if (i < 0) return [p(marker), ...blocks];
  return blocks.map((b, j) => (j === i && b.type === "paragraph" ? { ...b, runs: [{ text: `${marker} ` }, ...b.runs] } : b));
}
function appendToFirst(blocks: Block[], marker: string): Block[] {
  const i = blocks.findIndex((b) => b.type === "paragraph");
  if (i < 0) return [p(marker), ...blocks];
  return blocks.map((b, j) => (j === i && b.type === "paragraph" ? { ...b, runs: [...b.runs, { text: ` ${marker}` }] } : b));
}

const key = (s: string) => contentStems(s).sort().join(" ") || normalizeText(s);
function overlap(source: TableBlock, template: TableBlock): boolean {
  if (!source.header || !template.header) return false;
  const heads = new Set(source.rows[0]!.map(key));
  return template.rows[0]!.filter((h) => heads.has(key(h))).length >= Math.min(2, template.rows[0]!.length);
}

/** Fills the prospect's own table. Their row and column order never changes; empty rows are for the prospect's list items. */
export function fillTemplate(template: TableBlock, source?: TableBlock): TableBlock {
  const head = template.header ? template.rows[0]! : [];
  const columns = source?.header ? head.map((h) => source.rows[0]!.findIndex((x) => key(x) === key(h))) : [];
  const bySourceLabel = new Map((source?.rows.slice(1) ?? []).map((r) => [key(r[0] ?? ""), r]));
  const spare = (source?.rows.slice(1) ?? []).slice();
  const body = template.rows.slice(template.header ? 1 : 0).map((row) => {
    const label = row[0]?.trim() ?? "";
    const from = label ? bySourceLabel.get(key(label)) : spare.shift();
    return row.map((cell, c) => {
      if (cell.trim()) return cell;
      const value = from && (columns[c] ?? -1) >= 0 ? from[columns[c]!]?.trim() : "";
      return value || verifyMarker([head[c]?.toLowerCase().replace(/\busd\b/, "USD") || "value", label && `for ${label.toLowerCase()}`].filter(Boolean).join(" "));
    });
  });
  return { ...template, rows: [...(template.header ? [head] : []), ...body] };
}

/** Shortens to the stated limits at sentence boundaries. Tables are kept whole and counted first. */
export function fitLimits(blocks: Block[], limits: Limits): Block[] {
  if (!limitStatus(blocks, limits).over) return blocks;
  const cap = { words: limits.words ?? Infinity, chars: limits.chars ?? Infinity, sentences: limits.sentences ?? Infinity };
  const tables = blocks.filter((b) => b.type === "table");
  const spent = limitStatus(tables, {});
  let words = spent.words, chars = spent.chars, sentences = spent.sentences, full = false;
  const take = (s: string): boolean => {
    const w = countWords(s), n = countSentences(s);
    if (full || words + w > cap.words || chars + s.length + 1 > cap.chars || sentences + n > cap.sentences) return !(full = true);
    words += w; chars += s.length + 1; sentences += n;
    return true;
  };
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.type === "table") { out.push(b); continue; }
    if (full) continue;
    if (b.type === "list") {
      const items = b.items.filter((i) => take(plain(i.runs)));
      if (items.length) out.push({ ...b, items });
      continue;
    }
    const kept = splitSentences(plain(b.runs)).filter(take);
    if (kept.length) out.push(kept.join(" ") === plain(b.runs) ? b : p(kept.join(" ")));
  }
  return isEmpty(out) ? blocks : out;
}

/** "More concise" without a model: keeps the opening of each paragraph and the first items of long lists. */
export function condense(blocks: Block[], share = 0.6): Block[] {
  return blocks.map((b): Block => {
    if (b.type === "table") return b;
    if (b.type === "list") return { ...b, items: b.items.slice(0, Math.max(3, Math.ceil(b.items.length * share))) };
    const all = splitSentences(plain(b.runs));
    return all.length < 2 ? b : p(all.slice(0, Math.max(1, Math.round(all.length * share))).join(" "));
  });
}

/** "More detailed" without a model: adds approved sentences from the other matches that the draft doesn't already say. */
export function expand(blocks: Block[], ctx: DraftContext, used: Map<string, string>): Block[] {
  const have = new Set(splitSentences(blocksToCountableText(blocks)).map(normalizeText));
  const haveStems = new Set(contentStems(blocksToText(blocks)));
  const ids = new Set(conceptsIn(ctx.question.questionText).map((k) => k.id)), stems = new Set(contentStems(ctx.question.questionText));
  const out = [...blocks];
  for (const m of ctx.matches.filter(usable)) {
    const source = m.relation === "different" ? renameStrategy(m.blocks, m.strategyName, ctx.strategyName) : m.blocks;
    const extra = source.filter((b) => b.type === "paragraph").flatMap((b) => splitSentences(blocksToText([b]))).filter((s) => {
      const st = contentStems(s);
      const novel = st.filter((x) => !haveStems.has(x)).length / Math.max(1, st.length);
      return !have.has(normalizeText(s)) && novel > 0.4 && relevance(s, ids, stems) > 0.15;
    }).slice(0, 4);
    if (extra.length) { out.push(p(extra.join(" "))); used.set(m.pairId, used.get(m.pairId) ?? "Added detail"); extra.forEach((s) => contentStems(s).forEach((x) => haveStems.add(x))); }
  }
  return out;
}
