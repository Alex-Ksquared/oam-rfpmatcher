import { blocksToText } from "@/lib/blocks";
import { detectLimits, hasLimits } from "@/lib/limits";
import { truncate } from "@/lib/text";
import type { DocumentKind, ExtractedQuestion, Limits, ResponseType, SourceBlock, SubQuestion } from "@/lib/types";
import { classifyCategory } from "./classify";
import { cellToBlocks, sourceToBlocks, tableBlock } from "./convert";
import { isSubLabel, parseLabel, type Label } from "./labels";

const OPENER = /^(?:please|provide|describe|explain|list|discuss|identify|state|outline|detail|indicate|complete|attach|confirm|disclose|summari[sz]e|specify|include|give|name|submit|enclose|define|compare|illustrate|address|comment|elaborate|show|report|estimate|break down|furnish|has|have|does|do|did|is|are|was|were|what|how|who|whom|whose|when|where|which|why|will|would|can|could|should|to what extent|in what|for (?:each|the|what)|if (?:so|yes|not|the|any|your|applicable))\b/i;
export const isQuestionText = (s: string): boolean => /\?(?:\s|$|["')\]])/.test(s) || OPENER.test(s.replace(/^["'“(]+/, ""));

const PLACEHOLDER = /^[\[(<]?\s*(?:(?:please\s+)?(?:insert|enter|type|provide)?\s*(?:your\s+)?(?:answers?|responses?)(?:\s+(?:here|below|in (?:the )?table below|in table))?|click (?:or tap )?here to enter text)\s*[:.]?\s*[\])>]?$/i;
const YES_NO = /^(?:[☐☒☑□■]|\[\s?[xX]?\s?\])?\s*yes\s*(?:\/|\||or|,)?\s*(?:[☐☒☑□■]|\[\s?[xX]?\s?\])?\s*no\s*[☐□]?\.?$/i;
const INSTRUCTION = /^(?:\(|\[)?\s*(?:please\s+(?:limit|note|do not|attach|refer|use|keep|restrict|answer|respond)|note\s*:|instructions?\s*:|limit\b|maximum\b|max\b|(?:your\s+)?(?:response|answer|reply)s?\s+(?:must|should|may|is|are|limited|to)|no more than|not to exceed|responses?\s+(?:limited|must)|if (?:yes|no|so|not)\b[^?]*$|in \w+ (?:sentences|words) or|\d+ (?:words|sentences|characters))/i;
const BOILERPLATE = /\b(?:instructions? (?:to|for) (?:respondents|bidders|proposers|completing)|general instructions|table of contents|^contents$|signature page|signatures?$|certification|disclaimer|confidentiality (?:notice|statement)|important (?:information|notice)|terms and conditions|submission (?:instructions|requirements)|evaluation criteria|timeline|schedule of events)\b/i;
const SECTION_NUMBERED = /^(?:Section|Part|Module|Appendix|Schedule)\b/i;
const TOC_LINE = /(?:\.\s?){4,}\s*\d+\s*$|\t+\d+\s*$/;
const ANSWER_PREFIX = /^(?:A|Answer|Response|Reply)\s*[:.]\s+/;
const QUESTION_PREFIX = /^(?:Q|Question)\s*[:.]\s+/;

type Token = { block: SourceBlock; label: Label | null; text: string };
type Open = Omit<ExtractedQuestion, "category" | "confidence" | "responseType" | "limits" | "instructions"> & {
  notes: string[]; answer: SourceBlock[]; label: Label | null; styled: boolean; asked: boolean; choice: boolean; score: number; fromTable: boolean; block: SourceBlock;
};
export type StructureResult = { questions: ExtractedQuestion[]; warnings: string[]; firstQuestion: number };

const allCaps = (s: string) => /[A-Z]{3}/.test(s) && s === s.toUpperCase() && !/:\s*\S/.test(s) && !/\d{3}/.test(s);
const words = (s: string) => s.split(/\s+/).length;
const isNumbered = (l: Label | null): l is Label => !!l && l.type !== "bullet" && !isSubLabel(l);

export function detectStructure(blocks: SourceBlock[], kind: DocumentKind): StructureResult {
  const result = scan(blocks, kind, true);
  // If leaving out instructions left nothing, the heading was misread. Keep everything instead.
  return result.questions.length ? result : scan(blocks, kind, false);
}

function scan(blocks: SourceBlock[], kind: DocumentKind, skipBoilerplate: boolean): StructureResult {
  const isBank = kind === "bank";
  const tokens: Token[] = blocks.filter((b) => b.kind !== "page_break").map((block) => {
    if (block.kind === "table") return { block, label: null, text: block.text };
    // Word numbering arrives as a separate label. Typed numbering is part of the text.
    const computed = block.label && block.label !== "•" ? parseLabel(`${block.label} x`).label : null;
    if (computed) return { block, label: { ...computed, raw: block.label!, number: block.label!.replace(/[.:]+$/, "") }, text: block.text.trim() };
    if (block.kind === "list_item") return { block, label: { raw: "•", type: "bullet", number: "", depth: 1, ordinal: 0, prefix: "" }, text: block.text.trim() };
    // "3  Describe…" in a styled question header is numbered even without a period. In body text a bare number is just a number.
    const bare = block.bold || block.shaded || block.kind === "heading" ? /^(\d{1,3})\s+(\S[\s\S]*)$/.exec(block.text.trim()) : null;
    if (bare && isQuestionText(bare[2]!)) {
      const { label } = parseLabel(`${bare[1]}. x`);
      if (label) return { block, label: { ...label, raw: bare[1]!, number: bare[1]! }, text: bare[2]! };
    }
    const { label, rest } = parseLabel(block.text);
    // "I am", "A. Smith" and years are not numbering.
    if (!label || !rest) return { block, label: label && !rest ? label : null, text: rest || block.text.trim() };
    return { block, label, text: rest };
  });
  // A label alone on its line belongs to the next paragraph.
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i]!, b = tokens[i + 1]!;
    if (a.label && a.block.kind !== "table" && a.text === a.block.text.trim() && parseLabel(a.text).rest === "" && b.block.kind !== "table" && !b.label) { b.label = a.label; a.text = ""; }
  }

  const labelledQuestions = tokens.filter((t) => t.block.kind !== "table" && isNumbered(t.label) && isQuestionText(t.text));
  const numberedDoc = labelledQuestions.length >= 3 || tokens.some((t) => t.block.kind === "table" && questionTable(t.block.rows!));
  const styledQuestions = labelledQuestions.filter((t) => t.block.bold || t.block.shaded || t.block.kind === "heading").length;
  /** Questions in this document are visually distinct from answers. */
  const styledDoc = labelledQuestions.length > 0 && styledQuestions / labelledQuestions.length > 0.6;

  const out: Open[] = [];
  const warnings: string[] = [];
  const stack: { rank: number; title: string }[] = [];
  let current: Open | null = null, skipping: { title: string; count: number; rank: number } | null = null;
  let last: Label | null = null, sectionLimits: Limits = {}, sinceSection = false;
  const orphans: SourceBlock[] = [];
  const sectionNotes: string[] = [];

  const sectionPath = () => stack.map((s) => s.title);
  const endSkip = () => { if (skipping?.count) warnings.push(`Left out “${truncate(skipping.title, 60)}” (${skipping.count} ${skipping.count === 1 ? "paragraph" : "paragraphs"}), which reads as instructions or boilerplate.`); skipping = null; };
  const openSection = (title: string, rank: number) => {
    endSkip();
    while (stack.length && stack.at(-1)!.rank >= rank) stack.pop();
    if (skipBoilerplate && BOILERPLATE.test(title) && !isQuestionText(title)) { skipping = { title, count: 0, rank }; current = null; return; }
    stack.push({ rank, title });
    current = null; last = null; sectionLimits = {}; sinceSection = true;
  };
  const ask = (t: Pick<Token, "block" | "label" | "text">, number: string, extra: Partial<Open> = {}): Open => {
    const q: Open = {
      sectionPath: sectionPath(), questionNumber: number, questionText: t.text.replace(QUESTION_PREFIX, ""), subQuestions: [], answerBlocks: [], templateBlocks: [], flags: [], page: t.block.page ?? null, sourceRange: [t.block.index, t.block.index],
      notes: [], answer: [], label: t.label, styled: !!(t.block.bold || t.block.shaded || t.block.kind === "heading"), asked: isQuestionText(t.text), choice: false, score: 0, fromTable: false, block: t.block, ...extra,
    };
    if (hasLimits(sectionLimits)) q.notes.push(...sectionNotes);
    out.push(q);
    current = q; sinceSection = false;
    return q;
  };
  const extend = (q: Open, b: SourceBlock) => { q.sourceRange = [q.sourceRange[0], Math.max(q.sourceRange[1], b.index)]; };

  const nextDeeper = (i: number, label: Label) => {
    for (let j = i + 1; j < tokens.length && j < i + 6; j++) {
      const n = tokens[j]!;
      if (n.block.kind === "table") return !!questionTable(n.block.rows!);
      if (!isNumbered(n.label)) { if (n.block.kind === "heading") return false; continue; }
      return n.label.depth > label.depth || n.label.prefix.startsWith(label.number) || (n.label.type !== label.type && n.label.ordinal === 1);
    }
    return false;
  };
  const follows = (label: Label, prev: Label | null) => {
    if (!prev) return label.ordinal <= 1;
    if (label.type === prev.type && label.prefix === prev.prefix && label.depth === prev.depth) return label.ordinal === prev.ordinal + 1 || (label.ordinal === prev.ordinal + 2);
    if (label.prefix && label.prefix === prev.number) return label.ordinal <= 1;
    const up = prev.prefix.split(".");
    return label.type === prev.type && label.depth < prev.depth && label.ordinal === Number(up[label.depth - 1] ?? -9) + 1 || (label.depth > 1 && label.ordinal <= 1 && label.prefix !== prev.prefix);
  };

  /** Returns a rank when the token is a section heading. Lower ranks sit higher in the hierarchy. */
  const headingRank = (t: Token, i: number): number | null => {
    const { block, label, text } = t;
    if (!text || block.kind === "table" || TOC_LINE.test(block.text)) return null;
    const asks = isQuestionText(text) || /\?/.test(text);
    const short = words(text) <= 14 && !/[.;,]$/.test(text);
    if (SECTION_NUMBERED.test(block.text) && label?.type === "section_word" && short) return 10;
    if (label?.type === "roman" && short && !asks) return 10;
    if (label?.type === "upper" && short && !asks && (block.kind === "heading" || block.bold || allCaps(text) || nextDeeper(i, label))) return stack.some((s) => s.rank === 10) ? 20 : 12;
    if (label && isNumbered(label) && short && !asks) {
      if (/\.0$/.test(label.number)) return 14;
      if (block.kind === "heading" || block.bold || allCaps(text) || block.shaded) { if (nextDeeper(i, label) || block.kind === "heading") return 14 + label.depth * 2; }
      else if (nextDeeper(i, label) && label.type === "decimal") return 14 + label.depth * 2;
      return null;
    }
    if (label && label.type !== "bullet") return null;
    if (block.kind === "heading" && !asks) return 10 + (block.level ?? 1) * 4 + 1;
    if (label) return null;
    if (block.kind === "heading" && asks) return words(text) <= 6 && !text.includes("?") && /^(?:list|state|report)/i.test(text) ? 15 : null;
    if (short && !asks && words(text) <= 6 && BOILERPLATE.test(text) && !(isBank && current)) return 12;
    if (short && !asks && words(text) <= 10 && !/:$/.test(text) && (allCaps(text) || (block.bold && !(isBank && current && styledDoc === false)))) {
      // In a bank document, a bold line inside an answer is a subheading unless a question follows.
      const next = tokens.slice(i + 1).find((n) => n.text);
      if (isBank && current && !(next && (isNumbered(next.label) || next.block.kind === "heading" || (next.block.bold && isQuestionText(next.text)) || (next.block.kind === "table" && questionTable(next.block.rows!))))) return null;
      return 40;
    }
    return null;
  };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    const { block, label, text } = t;
    if (!text && block.kind !== "table") { if (current) extend(current, block); continue; }
    if (block.kind !== "table" && TOC_LINE.test(block.text)) continue;

    if (block.kind === "table") {
      const parsed = questionTable(block.rows!);
      if (parsed && !(skipping && !parsed.header)) {
        endSkip();
        readQuestionTable(parsed, block);
        continue;
      }
      if (skipping) { (skipping as { count: number }).count++; continue; }
      if (current) {
        const q = current as Open;
        if (isBank && !q.fromTable) q.answer.push(block);
        else if (isBank) q.answer.push(block);
        else q.templateBlocks.push(tableBlock(block.rows!));
        extend(q, block);
      } else orphans.push(block);
      continue;
    }

    const rank = headingRank(t, i);
    if (rank !== null) {
      const title = block.label && label ? `${block.label} ${text}` : block.text.replace(/\s*\n\s*/g, " ").trim();
      const skip = skipping as { rank: number } | null;
      if (skip && rank > skip.rank && !label) continue;
      openSection(title, rank);
      continue;
    }
    if (skipping) {
      // A signature or instruction block ends when numbered questions start again in a document that numbers its questions.
      if (isBank && isNumbered(label) && isQuestionText(text) && follows(label, last)) endSkip();
      else { (skipping as { count: number }).count++; continue; }
    }

    const q = current as Open | null;
    const asks = isQuestionText(text);
    const styled = !!(block.bold || block.shaded || block.kind === "heading");

    if (isNumbered(label)) {
      const inOrder = follows(label, last) || (sinceSection && label.ordinal <= 1);
      let accept: boolean;
      if (!isBank) accept = asks || inOrder || !q;
      else if (styledDoc) accept = styled && (asks || inOrder);
      else accept = (asks && (inOrder || !q || label.depth > 1 || label.type === "q")) || (inOrder && label.type === "q") || (inOrder && label.depth > 1 && words(text) < 60 && !!last && last.type === label.type && last.depth === label.depth);
      if (accept) {
        if (label.type === "compound" && q && q.questionNumber === label.prefix && !q.answer.length && !isBank) { q.subQuestions.push({ label: label.number.slice(label.prefix.length), text }); extend(q, block); continue; }
        const item = ask(t, label.number);
        item.score = (inOrder ? 0.1 : -0.1) + 0.2;
        last = label;
        continue;
      }
    } else if (isSubLabel(label)) {
      if (q && !q.answer.length && (!isBank || asks || styled)) { q.subQuestions.push({ label: label!.raw.replace(/\.$/, ""), text }); extend(q, block); continue; }
      if (q && isBank && asks && (styled || !styledDoc) && (label!.ordinal === 1 || out.some((x) => x.questionNumber.endsWith(`(${String.fromCharCode(95 + label!.ordinal)})`)) || q.subQuestions.length > 0)) {
        const parent: string = q.questionNumber.replace(/\([a-z]\)$/, "");
        const item = ask(t, `${parent}(${/[a-z]+/i.exec(label!.raw)![0]})`);
        item.score = 0.15;
        continue;
      }
      if (!q && asks) { ask(t, label!.number).score = 0.05; continue; }
    } else if (QUESTION_PREFIX.test(block.text) || (!label && asks && (!numberedDoc || !q) && !(q && isBank && !styled && !q.answer.length) && !INSTRUCTION.test(text) && (!isBank || styled || (/\?$/.test(text) && words(text) < 45)) && !(q && !isBank && numberedDoc))) {
      ask(t, "").score = styled ? 0.1 : 0;
      continue;
    } else if (isBank && styledDoc && styled && asks && !label && /\?$/.test(text)) {
      ask(t, "").score = 0;
      continue;
    }

    if (!q) {
      if (!asks && /\b(?:each|every|all|section)\b/i.test(text) && hasLimits(detectLimits(text)) && stack.length) { sectionLimits = detectLimits(text); sectionNotes.splice(0, Infinity, text); }
      orphans.push(block);
      continue;
    }
    extend(q, block);
    if (PLACEHOLDER.test(text) || (YES_NO.test(text) && !/[☒☑]|\[x\]/i.test(text))) { if (YES_NO.test(text)) q.choice = true; continue; }
    const prefixed = isBank && ANSWER_PREFIX.test(text);
    if (isBank) {
      if (!q.answer.length && !prefixed && !styled && INSTRUCTION.test(text) && hasLimits(detectLimits(text))) q.notes.push(text);
      else if (!q.answer.length && !prefixed && styledDoc && styled && asks) q.questionText += `\n${block.text}`;
      else q.answer.push(prefixed ? { ...block, text: text.replace(ANSWER_PREFIX, ""), runs: undefined } : block);
    } else if (INSTRUCTION.test(text) || (hasLimits(detectLimits(text)) && !asks)) q.notes.push(block.text);
    else if (label?.type === "bullet") {
      const tail = q.subQuestions.at(-1);
      if (tail) tail.text += `\n• ${text}`; else q.questionText += `\n• ${text}`;
    } else if (q.subQuestions.length && !asks) q.subQuestions.at(-1)!.text += `\n${block.text}`;
    else if (asks || block.kind === "list_item") q.questionText += `\n${block.kind === "list_item" && block.label ? `${block.label} ` : ""}${block.text}`;
    else { q.notes.push(block.text); q.flags.push("Contains text that may belong to another question"); }
  }
  endSkip();

  function readQuestionTable(table: QuestionTable, block: SourceBlock) {
    for (const row of table.rows) {
      const number = table.number >= 0 ? row[table.number]!.trim() : "";
      const cell = row[table.question]!.trim();
      if (!cell && !number) {
        const tail = table.answer >= 0 ? row[table.answer]!.trim() : "";
        if (tail && current) (current as Open).answerBlocks.push(...cellToBlocks(tail));
        continue;
      }
      const split = number ? { label: parseLabel(number).label, rest: cell } : parseLabel(cell);
      const others = row.filter((_, c) => c !== table.number && c !== table.question).join("").trim();
      const isTitle = !others && !isQuestionText(split.rest) && words(cell) <= 14 && (!split.label || /\.0$/.test(split.label.number) || split.label.type === "roman" || split.label.type === "upper" || table.rows.some((r) => r !== row && (r[table.number] ?? r[table.question] ?? "").trim().startsWith(`${split.label!.number}.`)));
      if (isTitle) { openSection(`${number ? `${number} ` : ""}${cell}`, split.label && split.label.depth > 1 && !/\.0$/.test(split.label.number) ? 18 : 14); continue; }
      const [first = "", ...more] = split.rest.split("\n");
      const subs: SubQuestion[] = [];
      let body = first;
      for (const line of more) { const l = parseLabel(line); if (isSubLabel(l.label)) subs.push({ label: l.label!.raw.replace(/\.$/, ""), text: l.rest }); else if (subs.length) subs.at(-1)!.text += `\n${line}`; else body += `\n${line}`; }
      const q = ask({ block, label: split.label, text: body }, split.label?.number ?? number.replace(/[.:]$/, ""), { subQuestions: subs, fromTable: true });
      q.score = 0.25;
      if (table.yes >= 0) {
        q.choice = true;
        const marked = (c: number) => c >= 0 && /^(?:x|✓|✔|☒|☑|yes|no|y|n)$/i.test(row[c]!.trim());
        const comment = table.answer >= 0 ? row[table.answer]!.trim() : "";
        if (isBank) q.answerBlocks = cellToBlocks([marked(table.yes) ? "Yes" : marked(table.no) ? "No" : "", comment].filter(Boolean).join("\n"));
        continue;
      }
      const answer = table.answer >= 0 ? row[table.answer]!.trim() : "";
      if (PLACEHOLDER.test(answer)) { if (/table/i.test(answer)) q.flags.push("Answer expected in the table below"); }
      else if (answer && isBank) q.answerBlocks = cellToBlocks(answer);
      else if (answer) q.notes.push(answer);
    }
  }

  const numbers = new Map<string, number>();
  const questions = out.map((q): ExtractedQuestion => {
    const flags = q.flags.filter((f, i, a) => a.indexOf(f) === i && !(f.startsWith("Answer expected") && (q.templateBlocks.length || q.answer.length)));
    const answerBlocks = isBank ? [...q.answerBlocks, ...sourceToBlocks(q.answer)] : [];
    const text = q.questionText.trim();
    const full = [text, ...q.subQuestions.map((s) => s.text), ...q.notes].join("\n");
    const key = `${q.sectionPath.join("/")}#${q.questionNumber}`;
    numbers.set(key, (numbers.get(key) ?? 0) + 1);
    let confidence = 0.5 + q.score + (q.asked ? 0.2 : -0.05) + (styledDoc && q.styled ? 0.05 : 0) + (q.sectionPath.length ? 0.03 : -0.05);
    if (!q.questionNumber) { confidence -= 0.1; flags.push("No question number"); }
    if (q.questionNumber && numbers.get(key)! > 1) { confidence -= 0.2; flags.push("Number repeats in this section"); }
    if (text.length > 900) { confidence -= 0.2; flags.push("Unusually long question"); }
    if (isBank && !blocksToText(answerBlocks).trim()) { confidence -= 0.35; flags.push("No answer found"); }
    if (flags.includes("Contains text that may belong to another question")) confidence -= 0.15;
    const limits: Limits = { ...(!isBank || q.notes.length ? sectionLimitsOf(q) : {}), ...detectLimits(full) };
    return {
      sectionPath: q.sectionPath, questionNumber: q.questionNumber, questionText: text, subQuestions: q.subQuestions, instructions: q.notes.length ? q.notes.join("\n") : null,
      answerBlocks, templateBlocks: q.templateBlocks, limits, responseType: responseType(text, q), category: classifyCategory(`${text} ${q.subQuestions.map((s) => s.text).join(" ")}`, q.sectionPath),
      confidence: Math.round(Math.min(0.98, Math.max(0.05, confidence)) * 100) / 100, flags, page: q.page, sourceRange: q.sourceRange,
    };
  });
  const firstQuestion = questions[0]?.sourceRange[0] ?? blocks.length;
  const stray = orphans.filter((b) => b.index > firstQuestion && b.text.trim());
  if (stray.length) warnings.push(`${stray.length} ${stray.length === 1 ? "paragraph was" : "paragraphs were"} not assigned to a question: ${stray.slice(0, 3).map((b) => `“${truncate(b.text.replace(/\s+/g, " "), 70)}”`).join(", ")}${stray.length > 3 ? " and others" : ""}.`);
  if (!questions.length) warnings.push("No questions were found. Check that this is a questionnaire, or paste the question text.");
  return { questions, warnings, firstQuestion };
}
const sectionLimitsOf = (q: Open): Limits => detectLimits(q.notes.join("\n"));

function responseType(text: string, q: Open): ResponseType {
  if (q.templateBlocks.length || /\b(?:complete|fill (?:in|out)) the (?:table|chart|schedule)\b|\b(?:in|using) (?:the )?table(?: format)?\b|\bprovide a table\b/i.test(text) || q.flags.some((f) => f.startsWith("Answer expected"))) return "table";
  if (/^(?:please\s+)?(?:attach|enclose|submit)\b|^(?:please\s+)?(?:provide|include) (?:a )?(?:copy|copies|sample)\b/i.test(text)) return "attachment";
  if (q.choice || (/^(?:is|are|does|do|has|have|will|would|can|did|was|were)\b/i.test(text) && !q.subQuestions.length && !/\b(?:describe|explain|provide|how|what|why|identify|detail|by whom|when)\b/i.test(text))) return "yes_no";
  return "narrative";
}

type QuestionTable = { header: boolean; rows: string[][]; number: number; question: number; answer: number; yes: number; no: number };
/** Recognizes tables whose rows are questions, with answers in the adjacent column. */
export function questionTable(rows: string[][]): QuestionTable | null {
  if (!rows.length || rows[0]!.length < 2) return null;
  const head = rows[0]!.map((c) => c.trim().toLowerCase());
  const find = (p: RegExp) => head.findIndex((c) => p.test(c));
  const question = find(/^(?:questions?|request|item|requirement|topic|question text|description)$/), answer = find(/^(?:manager |firm |your )?(?:answers?|responses?|comments?|reply|details|explanation)(?: \/ comments)?$/);
  const yes = find(/^(?:yes|y)$/), no = yes >= 0 ? find(/^(?:no|n)$/) : -1;
  const number = head.findIndex((c, i) => /^(?:#|no\.?|ref\.?|number|q ?#|question ?#|id|q)$/.test(c) && i !== no);
  if (question >= 0 && (answer >= 0 || yes >= 0)) return { header: true, rows: rows.slice(1), number: number === question ? -1 : number, question, answer, yes, no };

  // No header row: most rows must start with a number and read as questions.
  const width = rows[0]!.length;
  if (width > 4) return null;
  const numberFirst = rows.filter((r) => { const l = parseLabel(r[0]!); return l.label && !l.rest && l.label.type !== "bullet"; }).length / rows.length > 0.6;
  const col = numberFirst ? 1 : 0;
  if (numberFirst && width < 3 && !rows.some((r) => isQuestionText(r[1]!))) return null;
  const asked = rows.filter((r) => { const l = parseLabel(r[col]!); return isQuestionText(l.rest) && (numberFirst || !!l.label || /\?/.test(r[col]!)); }).length;
  if (rows.length < 1 || asked / rows.length < 0.5) return null;
  return { header: false, rows, number: numberFirst ? 0 : -1, question: col, answer: width > col + 1 ? col + 1 : -1, yes: -1, no: -1 };
}
