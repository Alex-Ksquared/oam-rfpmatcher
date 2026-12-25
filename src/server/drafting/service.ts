import "server-only";
import { asc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { blocksToMarkdown, blocksToText, isEmpty, p } from "@/lib/blocks";
import { limitStatus } from "@/lib/limits";
import type { Block, DraftControl, SourceUsed } from "@/lib/types";
import { factVerification, findVerifyMarkers } from "@/lib/verify";
import { aiMode } from "@/server/ai";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";
import { getMatches } from "@/server/matching/service";
import { saveAnswer } from "@/server/rfps/answers";
import { getProject, getQuestion, type Project } from "@/server/rfps/projects";
import { getSettings, listStrategies } from "@/server/settings";
import { compose, condense, expand, fitLimits, renameStrategy } from "./compose";
import { FIRM_CONTEXT, type DraftContext, type DraftFact, type DraftMatch } from "./context";
import { draftWithClaude, summarizeWithClaude } from "./draft-claude";
import { applyGuardrails, formatFact, guardInputFrom, type GuardInput } from "./guardrails";
import { splitSentences } from "./sentences";

async function loadFacts(strategyId: string | null): Promise<DraftFact[]> {
  const { stalenessDays } = await getSettings();
  const rows = await (await getDb()).select().from(t.firmFacts).orderBy(asc(t.firmFacts.key));
  return rows.filter((f) => !f.strategyId || f.strategyId === strategyId).map((f) => {
    const { verified, reason } = factVerification(f, stalenessDays);
    return { id: f.id, key: f.key, label: f.label, value: f.value, unit: f.unit, asOfDate: f.asOfDate, strategyId: f.strategyId, verified, reason, forDisclosure: f.approvedForDisclosure };
  });
}
async function loadClientNames(): Promise<string[]> {
  const rows = await (await getDb()).select({ prospect: t.sourceDocuments.prospect, consultant: t.sourceDocuments.consultant }).from(t.sourceDocuments).where(or(isNotNull(t.sourceDocuments.prospect), isNotNull(t.sourceDocuments.consultant)));
  return [...new Set(rows.flatMap((r) => [r.prospect, r.consultant]).filter((n): n is string => !!n))];
}
async function loadBoilerplate(key: string): Promise<string> {
  const [row] = await (await getDb()).select().from(t.boilerplate).where(eq(t.boilerplate.key, key));
  const text = row ? blocksToMarkdown(row.blocks) : "";
  return findVerifyMarkers(text).length ? "" : text;
}

export async function loadDraftContext(project: Project, questionId: string): Promise<DraftContext> {
  const question = await getQuestion(project.id, questionId);
  const [matches, facts, clientNames, disclosures, strategies] = await Promise.all([getMatches(questionId), loadFacts(project.strategyId), loadClientNames(), loadBoilerplate("disclosures"), listStrategies()]);
  const firmWide = new Set(strategies.filter((s) => s.isFirmWide).map((s) => s.name));
  return {
    question, facts, clientNames, disclosures, strategyName: project.strategyName, prospect: project.prospect,
    matches: matches.map((m): DraftMatch => ({
      rank: m.rank, pairId: m.pair.id, scorePct: m.scorePct, band: m.band, questionText: m.pair.questionText, blocks: m.pair.answerBlocks, markdown: m.pair.answerMarkdown, sourceTitle: m.pair.sourceTitle, strategyName: m.pair.strategyName,
      relation: firmWide.has(m.pair.strategyName) ? "firm_wide" : m.pair.strategyName === project.strategyName ? "same" : "different",
      asOfDate: m.pair.asOfDate, freshness: m.pair.freshness, approved: m.pair.complianceStatus === "Approved", gaps: m.gaps, rationale: m.rationale,
    })),
  };
}

export type DraftOutput = { blocks: Block[]; sourcesUsed: SourceUsed[]; notes: string; origin: "claude" | "match_verbatim"; label: string };

/** Produces a draft without saving it. */
export async function generateDraft(ctx: DraftContext, control: DraftControl, options: { current?: Block[]; strategyId: string | null; userId?: string | null }): Promise<DraftOutput> {
  const current = options.current && !isEmpty(options.current) ? options.current : undefined;
  if (control.type === "tailor") ctx = { ...ctx, strategyName: control.strategy };
  const guard = guardInputFrom(ctx, options.strategyId);
  // Figures a reviewer already typed into the current draft were a person's decision, so revisions keep them.
  const guardRevision: GuardInput = current && control.type !== "generate" ? { ...guard, questionText: `${guard.questionText}\n${blocksToText(current)}` } : guard;
  const label = LABELS[control.type](control as never);

  if (control.type === "adopt") {
    const match = ctx.matches.find((m) => m.rank === control.rank);
    if (!match) throw new AppError("bad_request", `This question has no Match #${control.rank}.`);
    const { blocks, factsUsed, notes } = applyGuardrails(match.blocks, guard);
    return finish(blocks, new Map([[match.pairId, "Adopted verbatim"]]), factsUsed, notes, "match_verbatim");
  }

  const limits = control.type === "tighten" ? { ...ctx.question.limits, words: Math.min(control.words, ctx.question.limits.words ?? Infinity) } : ctx.question.limits;
  if (aiMode() === "demo") {
    const { blocks, used, notes } = demo(limits);
    const guarded = applyGuardrails(blocks, guardRevision);
    // Markers can be longer than what they replace, so check the limit once more.
    return finish(fitLimits(guarded.blocks, limits), used, guarded.factsUsed, [...notes, ...guarded.notes], "claude");
  }

  let draft = await draftWithClaude(ctx, control, { current, userId: options.userId });
  let guarded = applyGuardrails(draft.blocks, guardRevision);
  const status = limitStatus(guarded.blocks, limits);
  if (status.over) {
    draft = await draftWithClaude(ctx, control, { current, userId: options.userId, retryNote: `Your previous attempt was over the limit: ${status.messages.join("; ")}. Write a shorter answer that fits.` });
    guarded = applyGuardrails(draft.blocks, guardRevision);
  }
  const still = limitStatus(guarded.blocks, limits);
  const used = new Map(draft.pairs.filter((s) => ctx.matches.some((m) => m.pairId === s.pairId)).map((s) => [s.pairId, s.howUsed]));
  const cited = ctx.facts.filter((f) => draft.factKeys.some((k) => k.key === f.key) && !guarded.factsUsed.includes(f));
  return finish(guarded.blocks, used, [...guarded.factsUsed, ...cited], [draft.notes, ...guarded.notes, ...(still.over ? [`Still over the limit: ${still.messages.join("; ")}.`] : [])], "claude");

  function demo(limit: typeof limits): { blocks: Block[]; used: Map<string, string>; notes: string[] } {
    const kept = new Map<string, string>();
    if (current && control.type === "tighten") return { blocks: fitLimits(current, limit), used: kept, notes: [] };
    if (current && control.type === "concise") return { blocks: condense(current), used: kept, notes: [] };
    if (current && control.type === "detailed") { const blocks = expand(current, ctx, kept); return { blocks: fitLimits(blocks, limit), used: kept, notes: blocks.length === current.length ? ["The matches hold no further relevant detail to add."] : [] }; }
    if (current && control.type === "tailor") return { blocks: ctx.matches.reduce((b, m) => renameStrategy(b, m.strategyName, control.strategy), current), used: kept, notes: [`Strategy names were changed to ${control.strategy}. Confirm each statement holds for it.`] };
    if (control.type === "instruction") {
      const shorter = /\b(?:short|concise|tight|brief|trim|cut)/i.test(control.text), longer = /\b(?:long|detail|expand|more on|elaborate)/i.test(control.text);
      const base = current ?? compose(ctx).blocks;
      return { blocks: fitLimits(shorter ? condense(base) : longer ? expand(base, ctx, kept) : base, limit), used: kept, notes: ["Demo AI can only shorten or expand. Free-text instructions need a Claude API key."] };
    }
    const made = compose({ ...ctx, question: { ...ctx.question, limits: limit } });
    if (control.type === "concise") made.blocks = condense(made.blocks);
    return made;
  }
  function finish(blocks: Block[], pairs: Map<string, string>, facts: DraftFact[], notes: string[], origin: DraftOutput["origin"]): DraftOutput {
    const sourcesUsed: SourceUsed[] = [
      ...ctx.matches.filter((m) => pairs.has(m.pairId)).map((m) => ({ kind: "pair" as const, pairId: m.pairId, label: m.sourceTitle, howUsed: pairs.get(m.pairId)!, scorePct: m.scorePct, freshness: m.freshness })),
      ...facts.map((f) => ({ kind: "fact" as const, factId: f.id, label: f.label, howUsed: "Value inserted from Firm Facts", verified: f.verified })),
    ];
    const stale = ctx.matches.filter((m) => pairs.has(m.pairId) && m.freshness === "Stale").map((m) => `#${m.rank}`);
    const all = [...notes, stale.length ? `Match ${stale.join(" and ")} ${stale.length > 1 ? "are" : "is"} stale, so ${stale.length > 1 ? "their" : "its"} figures were not carried over.` : ""].filter(Boolean);
    return { blocks, sourcesUsed, notes: all.join(" "), origin, label };
  }
}
type Of<K extends DraftControl["type"]> = Extract<DraftControl, { type: K }>;
const LABELS: { [K in DraftControl["type"]]: (c: Of<K>) => string } = {
  generate: () => "Recommended draft", tighten: (c) => `Tightened to ${c.words} words`, tailor: (c) => `Tailored for ${c.strategy}`, concise: () => "More concise", detailed: () => "More detailed",
  adopt: (c) => `Adopted Match #${c.rank} verbatim`, instruction: (c) => `Instruction: ${c.text.slice(0, 80)}`,
};

/** Generates and saves an answer for one question. */
export async function draftQuestion(projectId: string, questionId: string, control: DraftControl, userId: string | null, project?: Project): Promise<{ version: number }> {
  project ??= await getProject(projectId);
  const ctx = await loadDraftContext(project, questionId);
  const db = await getDb();
  const [current] = await db.select().from(t.answers).where(eq(t.answers.rfpQuestionId, questionId));
  const strategies = await listStrategies();
  const strategyId = control.type === "tailor" ? (strategies.find((s) => s.name === control.strategy)?.id ?? null) : project.strategyId;
  if (control.type === "tailor") ctx.facts = await loadFacts(strategyId);
  const out = await generateDraft(ctx, control, { current: current?.contentBlocks, strategyId, userId });
  // A revision keeps the sources of the draft it started from.
  const revision = control.type !== "generate" && control.type !== "adopt";
  const id = (s: SourceUsed) => (s.kind === "pair" ? s.pairId : s.factId);
  const sourcesUsed = revision && current ? [...out.sourcesUsed, ...current.sourcesUsed.filter((s) => !out.sourcesUsed.some((n) => id(n) === id(s)))] : out.sourcesUsed;
  // Someone may have edited while the draft was being written; the version check turns that into a conflict instead of a lost edit.
  return saveAnswer({ questionId, blocks: out.blocks, origin: out.origin, userId, sourcesUsed, reviewerNotes: out.notes || null, label: out.label, expectedVersion: current?.version ?? 0 });
}

const SUMMARY_TOPICS = ["Investment Philosophy", "Investment Process & Research", "Portfolio Construction", "Risk Management & Risk Control", "Operations & Client Servicing"];

/** One-page executive summary from approved answers and firm facts. Returns blocks for the caller to save. */
export async function draftExecutiveSummary(projectId: string, userId: string | null = null): Promise<Block[]> {
  const project = await getProject(projectId);
  const db = await getDb();
  const rows = await db.select({ q: t.rfpQuestions, a: t.answers }).from(t.rfpQuestions).innerJoin(t.answers, eq(t.answers.rfpQuestionId, t.rfpQuestions.id)).where(eq(t.rfpQuestions.projectId, projectId)).orderBy(asc(t.rfpQuestions.orderIndex));
  const approved = rows.filter((r) => r.q.status === "Approved" && !isEmpty(r.a.contentBlocks));
  const facts = await loadFacts(project.strategyId);
  // Approved answers in this response are approved text, so their figures may be repeated.
  const guard: GuardInput = { matches: [], facts, questionText: approved.map((r) => blocksToText(r.a.contentBlocks)).join("\n"), prospect: project.prospect, clientNames: await loadClientNames(), strategyId: project.strategyId };
  let blocks: Block[];
  if (aiMode() === "claude") {
    blocks = await summarizeWithClaude({
      answers: approved.map((r) => ({ question: r.q.questionText, answer: r.a.contentMarkdown })), strategyName: project.strategyName, prospect: project.prospect, userId,
      facts: facts.filter((f) => f.verified && f.forDisclosure).map((f) => `${f.label}: ${formatFact(f)}${f.asOfDate ? ` (as of ${f.asOfDate})` : ""}`).join("\n"),
    });
  } else {
    const used = new Set<string>();
    const paragraphs = SUMMARY_TOPICS.flatMap((category) => {
      const row = approved.find((r) => r.q.category === category && !used.has(r.q.id) && r.a.contentBlocks.some((b) => b.type === "paragraph"));
      if (!row) return [];
      used.add(row.q.id);
      const sentences = row.a.contentBlocks.filter((b) => b.type === "paragraph").flatMap((b) => splitSentences(blocksToText([b]))).map((s) => s.replace(/^\([a-z]\)\s*/, "")).filter((s) => !findVerifyMarkers(s).length && !/:$/.test(s)).slice(0, 3);
      return sentences.length ? [p(sentences.join(" "))] : [];
    });
    blocks = [
      p(`Oberweis Asset Management (the Firm) is pleased to present its response${project.prospect ? ` to ${project.prospect}` : ""} for the ${project.strategyName} mandate. ${FIRM_CONTEXT.identity.replace("Oberweis Asset Management is", "The Firm is")} ${FIRM_CONTEXT.offices}`),
      ...(paragraphs.length ? paragraphs : [p(FIRM_CONTEXT.process)]),
      p("The sections that follow answer each question in the order issued. The Firm would welcome the opportunity to discuss this response."),
    ];
  }
  return applyGuardrails(blocks, guard).blocks;
}

/** Questions in a project that have no answer text yet. */
export async function unansweredIds(projectId: string): Promise<string[]> {
  const db = await getDb();
  const qs = await db.select({ id: t.rfpQuestions.id }).from(t.rfpQuestions).where(eq(t.rfpQuestions.projectId, projectId)).orderBy(asc(t.rfpQuestions.orderIndex));
  if (!qs.length) return [];
  const answered = new Set((await db.select({ id: t.answers.rfpQuestionId, blocks: t.answers.contentBlocks }).from(t.answers).where(inArray(t.answers.rfpQuestionId, qs.map((q) => q.id)))).filter((a) => !isEmpty(a.blocks)).map((a) => a.id));
  return qs.map((q) => q.id).filter((id) => !answered.has(id));
}
