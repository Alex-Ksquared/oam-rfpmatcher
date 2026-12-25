import { conceptsIn, contentStems, isPartOf, isStrategySpecific } from "./concepts";

export type RerankQuestion = { questionText: string; subQuestions: { label: string; text: string }[]; strategyName: string };
export type StrategyRelation = "same" | "firm_wide" | "different";
export type RerankCandidate = { id: string; questionText: string; answerText: string; strategyName: string; relation: StrategyRelation };
export type RerankOutput = { id: string; intentOverlap: number; coverage: number; strategyFit: number; scopeGaps: string[]; rationale: string };

const lower = (s: string) => (/^(?:[A-Z]{2,}|[A-Z][a-z]+ [A-Z])/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? ""));
const clamp = (n: number) => Math.min(1, Math.max(0, n));

function dice(a: string[], b: string[]): number {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const x of A) if (B.has(x)) shared++;
  return (2 * shared) / (A.size + B.size);
}
const contained = (part: string[], whole: Set<string>) => (part.length ? part.filter((x) => whole.has(x)).length / part.length : 0);

export const strategyFitFor = (relation: StrategyRelation, specific: boolean): number => (relation === "same" ? 1 : relation === "firm_wide" ? (specific ? 0.75 : 0.95) : specific ? 0.3 : 0.75);

/** The separate things a question asks for: its lettered parts, or its sentences. */
export function questionParts(q: Pick<RerankQuestion, "questionText" | "subQuestions">): { label: string | null; text: string; minor?: boolean }[] {
  if (q.subQuestions.length) {
    const lead = q.subQuestions.reduce((s, sub) => s.replace(sub.text, " "), q.questionText).replace(/\(\w{1,3}\)/g, " ").trim();
    return [...(conceptsIn(lead).length ? [{ label: null, text: lead }] : []), ...q.subQuestions];
  }
  return q.questionText.split(/(?<=[?.!;])\s+|\n+/).map((s) => s.trim()).filter((s) => contentStems(s).length || conceptsIn(s).length).filter((s) => !DIRECTION.test(s))
    // "Provide a history, including the year founded and any changes" asks for three things.
    .flatMap((s) => { const [lead = s, ...rest] = s.split(CLAUSE).map((x) => x.trim()).filter(Boolean); return [{ label: null, text: lead }, ...rest.filter((x) => contentStems(x).length || conceptsIn(x).length).map((text) => ({ label: null, text, minor: true }))]; });
}
/** Directions about how to respond, not things to answer. */
const DIRECTION = /\b(?:words?|sentences?|characters?)\b.{0,20}\b(?:less|fewer|max\w*|limit)|no more than \d+|table below|following table|^(?:please )?provide a table|^if (?:so|yes|not|no)\b|^please (?:explain|describe)[.?]?$/i;
const CLAUSE = /,?\s+including\s+|,?\s+and\s+(?=(?:how|any|state|describe|what|at what|in what|who|whom|whether|explain|when|where|why|by whom|the)\b)/i;

/** Deterministic reranker for demo mode. Same output contract as Claude's. */
export function rerankLocal(q: RerankQuestion, candidates: RerankCandidate[]): RerankOutput[] {
  const full = [q.questionText, ...q.subQuestions.map((s) => s.text).filter((s) => !q.questionText.includes(s))].join(" ");
  const specific = isStrategySpecific(full, [q.strategyName]);
  const qConcepts = conceptsIn(full), qStems = contentStems(full);
  const parts = questionParts(q);

  return candidates.map((cand) => {
    const oldConcepts = conceptsIn(cand.questionText), oldIds = new Set(oldConcepts.map((k) => k.id)), oldFamilies = new Set(oldConcepts.map((k) => k.family));
    const oldStems = contentStems(cand.questionText);
    const answerIds = new Set(conceptsIn(cand.answerText).map((k) => k.id));
    const answerStems = new Set([...oldStems, ...contentStems(cand.answerText)]);
    const shared = qConcepts.filter((k) => oldIds.has(k.id));

    const lexical = dice(qStems, oldStems);
    let topical: number, sameTopic = false;
    if (qConcepts.length && oldConcepts.length) {
      // Topics that sit inside a broader one get half credit; topics that only share a family get a little.
      const near = qConcepts.filter((k) => !oldIds.has(k.id)).map((k) => (oldConcepts.some((o) => isPartOf(o.id, k.id)) ? 0.55 : oldFamilies.has(k.family) ? 0.25 : 0));
      const nested = near.includes(0.55);
      // Asking more than the old question matters more than the old question having asked more.
      const forward = (shared.length + near.reduce<number>((a, b) => a + b, 0)) / qConcepts.length, backward = (shared.length || (nested ? 0.6 : 0)) / oldConcepts.length;
      topical = 0.6 * forward + 0.4 * Math.min(1, backward);
      sameTopic = shared.length === qConcepts.length && backward >= 0.6;
      if (!shared.length && !nested) topical = Math.min(topical, 0.2);
    } else topical = lexical * (qConcepts.length || oldConcepts.length ? 0.55 : 1);
    const intentOverlap = clamp(0.72 * topical + 0.28 * Math.min(1, lexical * 1.35));

    const partScores = (parts.length ? parts : [{ label: null, text: full, minor: false }]).map((part) => {
      const ids = conceptsIn(part.text), stems = contentStems(part.text);
      const lex = contained(stems, answerStems);
      if (!ids.length) return { part, score: clamp(lex * 1.1), missing: [] as string[] };
      const hit = ids.map((k) => (oldIds.has(k.id) ? 1 : answerIds.has(k.id) ? (shared.length || oldConcepts.some((o) => isPartOf(o.id, k.id)) ? 0.8 : 0.35) : 0));
      const conceptScore = hit.reduce<number>((a, b) => a + b, 0) / hit.length;
      return { part, score: clamp(0.8 * conceptScore + 0.2 * Math.min(1, lex * 1.3)), missing: ids.filter((_, i) => hit[i] === 0).map((k) => k.name) };
    });
    const hasLetters = parts.some((p) => p.label);
    const weight = (p: { part: { minor?: boolean; label: string | null } }) => (p.part.minor ? 0.5 : hasLetters && !p.part.label ? 2 : 1);
    const coverage = partScores.reduce((s, p) => s + p.score * weight(p), 0) / partScores.reduce((s, p) => s + weight(p), 0);

    const covered = (k: { id: string }) => oldIds.has(k.id) || answerIds.has(k.id);
    const scopeGaps = [...new Set(partScores.flatMap(({ part, score, missing }) => {
      const stems = contentStems(part.text);
      const unsaid = part.minor ? stems.length > 0 && contained(stems, answerStems) < 0.5 : score < 0.45 && !conceptsIn(part.text).some(covered);
      const topics = missing.length ? missing : unsaid ? [short(part.text)] : [];
      return part.label ? topics.slice(0, 1).map((topic) => `${part.label} ${topic}`) : topics;
    }))].slice(0, 5);
    return { id: cand.id, intentOverlap, coverage, strategyFit: strategyFitFor(cand.relation, specific), scopeGaps, rationale: explain() };

    function explain(): string {
      const where = cand.relation === "same" ? "" : cand.relation === "firm_wide" ? ", answered at firm level" : `, but written for ${cand.strategyName}`;
      const topic = join(shared.slice(0, 2).map((k) => lower(k.name)));
      const oldTopic = join(oldConcepts.slice(0, 2).map((k) => lower(k.name)));
      const lead = sameTopic ? `${scopeGaps.length ? "Covers" : "Asks the same question about"} ${topic}${where}.`
        : topic ? `Overlaps on ${topic}${where}${oldConcepts.length > shared.length ? `; the earlier question also covered ${join(oldConcepts.filter((k) => !shared.includes(k)).slice(0, 2).map((k) => lower(k.name)))}` : ""}.`
        : oldTopic && qConcepts.some((k) => oldConcepts.some((o) => isPartOf(o.id, k.id))) ? `Related topic: the earlier question asked about ${oldTopic}${where}.`
        : oldTopic ? `Different topic: the earlier question asked about ${oldTopic}${where}.`
        : lexical > 0.5 ? `Similar wording${where}.` : `Shares only general wording${where}.`;
      const gap = !scopeGaps.length ? (topic ? " No gaps found against the new question." : "") : ` Does not address ${join(scopeGaps.slice(0, 3).map(lower))}.`;
      return lead + gap;
    }
  });
}
const short = (s: string) => { const w = s.replace(/^(?:please\s+)?(?:describe|provide|explain|list|discuss|state|identify|any)\s+/i, "").replace(/[?.:;]+$/, "").split(/\s+/); return w.slice(0, 9).join(" ") + (w.length > 9 ? "…" : ""); };
