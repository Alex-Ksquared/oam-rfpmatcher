import { describe, expect, it } from "vitest";
import { blocksToText, p } from "@/lib/blocks";
import { limitStatus } from "@/lib/limits";
import type { Block, TableBlock } from "@/lib/types";
import { compose, fillTemplate, fitLimits, renameStrategy } from "@/server/drafting/compose";
import type { DraftContext, DraftFact, DraftMatch } from "@/server/drafting/context";
import { applyGuardrails, type GuardInput } from "@/server/drafting/guardrails";
import { generateDraft } from "@/server/drafting/service";

const match = (over: Partial<DraftMatch> & { blocks: Block[] }): DraftMatch => ({
  rank: 1, pairId: "p1", scorePct: 92, band: "strong", questionText: "Describe your sell discipline.", markdown: "", sourceTitle: "Past DDQ", strategyName: "Small-Cap Opportunities", relation: "same",
  asOfDate: "2026-09-30", freshness: "Fresh", approved: true, gaps: [], rationale: "", ...over,
});
const fact = (key: string, value: string, unit: string | null = null, verified = true): DraftFact => ({ id: key, key, label: key, value, unit, asOfDate: "2026-09-30", strategyId: null, verified, reason: null, forDisclosure: false });
const context = (questionText: string, matches: DraftMatch[], over: Partial<DraftContext["question"]> = {}, facts: DraftFact[] = []): DraftContext => ({
  question: { questionNumber: "1", questionText, subQuestions: [], instructions: null, limits: {}, responseType: "narrative", templateBlocks: [], sectionPath: [], category: "Other", ...over },
  matches, facts, strategyName: "Small-Cap Opportunities", prospect: "Example Plan", disclosures: "", clientNames: ["Lakeside Example Fund"],
});
const guard = (text: string, over: Partial<GuardInput> = {}) => {
  const result = applyGuardrails([p(text)], { matches: [], facts: [], questionText: "", prospect: "Example Plan", clientNames: [], ...over });
  return { ...result, text: blocksToText(result.blocks) };
};
const generate = async (ctx: DraftContext, control: Parameters<typeof generateDraft>[1] = { type: "generate" }, current?: Block[]) => {
  const out = await generateDraft(ctx, control, { strategyId: null, current });
  return { ...out, text: blocksToText(out.blocks) };
};

describe("guardrails", () => {
  it("replaces unsupported figures with a marker that names what is needed", () => {
    const { text } = guard("The Firm managed $1.2 billion in assets under management as of June 30, 2024.");
    expect(text).toContain("[VERIFY: firm AUM as of latest quarter-end]");
    expect(text).not.toMatch(/1\.2|2024/);
  });
  it("uses a verified firm fact instead of an old figure", () => {
    const { text, factsUsed } = guard("The Firm has 48 employees.", { facts: [fact("total_employees", "61")] });
    expect(text).toBe("The Firm has 61 employees.");
    expect(factsUsed.map((f) => f.key)).toEqual(["total_employees"]);
  });
  it("ignores facts that are not verified", () => {
    expect(guard("The Firm has 48 employees.", { facts: [fact("total_employees", "61", null, false)] }).text).toContain("[VERIFY: total employees]");
  });
  it("keeps figures from approved, current matches and drops the same figures once stale", () => {
    const line = "Portfolios hold 80 to 120 stocks.";
    expect(guard(line, { matches: [match({ blocks: [p(line)] })] }).text).toBe(line);
    expect(guard(line, { matches: [match({ blocks: [p(line)], freshness: "Stale" })] }).text).toMatch(/VERIFY.*see Match #1/);
    expect(guard(line, { matches: [match({ blocks: [p(line)], approved: false })] }).text).toContain("[VERIFY");
  });
  it("removes past clients and unsupported staff names", () => {
    const { text } = guard("For Lakeside Example Fund, Jane Placeholder, Portfolio Manager, leads the account.", { clientNames: ["Lakeside Example Fund"] });
    expect(text).not.toMatch(/Lakeside|Jane/);
    expect(text).toContain("[VERIFY: name of the current role holder]");
  });
  it("leaves rule numbers alone", () => {
    const line = "Soft dollars are used under Section 28(e) of the Securities Exchange Act of 1934.";
    expect(guard(line).text).toBe(line);
  });
  it("moves notes to colleagues out of the answer and keeps real policy statements", () => {
    const { text, notes } = guard("Compliance must approve every personal trade. Confirm whether this has changed before this answer is used.");
    expect(text).toBe("Compliance must approve every personal trade.");
    expect(notes.join(" ")).toContain("Confirm whether");
  });
  it("keeps the letter of a part that held only a note", () => {
    expect(guard("(b) [EXAMPLE / VERIFY] Confirm whether any change took place.", { fallback: "change in ownership" }).text).toBe("(b) [VERIFY: change in ownership]");
  });
});

describe("drafts without a model", () => {
  const sell = match({ blocks: [p("A holding is sold when the growth thesis weakens. It is also sold when the price reflects the growth.")] });

  it("answers lettered parts in the prospect's order and marks a part nothing covers", async () => {
    const ctx = context("Describe the following.", [sell], { subQuestions: [{ label: "(a)", text: "State the name of the custodian bank." }, { label: "(b)", text: "Describe when a holding is sold." }] });
    const { text } = await generate(ctx);
    expect(text.indexOf("(a)")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("(a)")).toBeLessThan(text.indexOf("(b)"));
    expect(text).toMatch(/\(a\) \[VERIFY: response on the name of the custodian bank\]/);
    expect(text).toMatch(/\(b\).*sold when/);
  });
  it("stays inside word and sentence limits", async () => {
    const long = match({ blocks: [p(Array.from({ length: 30 }, (_, i) => `Reason ${"abcdefghij"[i % 10]} is reviewed by the team every quarter.`).join(" "))] });
    const out = await generate(context("Describe your sell discipline.", [long], { limits: { words: 50, sentences: 5 } }));
    expect(limitStatus(out.blocks, { words: 50, sentences: 5 }).over).toBe(false);
  });
  it("writes a marked draft from firm context when nothing matches", async () => {
    const { text, notes } = await generate(context("Describe your use of quantum computing.", []));
    expect(text).toContain("[VERIFY: the Firm's use of quantum computing]");
    expect(text).toContain("Oberweis Asset Management");
    expect(notes).toMatch(/No strong prior match/);
  });
  it("does not build on matches below 60%", async () => {
    const { text } = await generate(context("Describe your sell discipline.", [match({ ...sell, scorePct: 48 })]));
    expect(text).not.toContain("growth thesis weakens");
  });
  it("prefers this strategy's answer over a slightly higher one for another strategy", () => {
    const other = match({ pairId: "other", rank: 1, scorePct: 100, relation: "different", strategyName: "Micro-Cap", blocks: [p("The Micro-Cap strategy sells early.")] });
    const out = compose(context("Describe your sell discipline.", [other, { ...sell, rank: 2, scorePct: 91 }]));
    expect(blocksToText(out.blocks)).toContain("growth thesis weakens");
  });
  it("renames the strategy and asks for confirmation when only another strategy's answer exists", async () => {
    const other = match({ relation: "different", strategyName: "Micro-Cap", blocks: [p("The Micro-Cap strategy sells when the thesis weakens.")] });
    const { text } = await generate(context("Describe your sell discipline.", [other]));
    expect(text).toContain("The Small-Cap Opportunities strategy sells");
    expect(text).toContain("[VERIFY: confirm this applies to Small-Cap Opportunities");
  });
  it("says yes or no is still needed", async () => {
    expect((await generate(context("Does the firm sell holdings when the thesis weakens?", [sell]))).text).toMatch(/^\[VERIFY: Yes or No\]/);
  });
  it("adopts a match word for word, still removing unapproved figures", async () => {
    const old = match({ freshness: "Stale", blocks: [p("The Firm has 48 employees and one process.")] });
    const out = await generate(context("Describe the firm.", [old]), { type: "adopt", rank: 1 });
    expect(out.origin).toBe("match_verbatim");
    expect(out.text).toMatch(/^The Firm has \[VERIFY: total employees[^\]]*\] employees and one process\.$/);
    await expect(generate(context("Describe the firm.", [old]), { type: "adopt", rank: 3 })).rejects.toThrow(/no Match #3/);
  });
  it("tightens to the requested number of words", async () => {
    const current = [p("A holding is sold when the growth thesis weakens. It is also sold when the price reflects the growth. The team reviews each thesis after every report.")];
    const out = await generate(context("Describe your sell discipline.", [sell]), { type: "tighten", words: 12 }, current);
    expect(limitStatus(out.blocks, { words: 12 }).over).toBe(false);
  });
});

describe("tables and wording", () => {
  const template: TableBlock = { type: "table", header: true, rows: [["Function", "Headcount"], ["Trading", ""], ["Research", ""]] };
  it("keeps the prospect's rows and columns and marks missing cells", () => {
    const source: TableBlock = { type: "table", header: true, rows: [["Function", "Location", "Headcount"], ["Research", "Chicago", "9"]] };
    expect(fillTemplate(template, source).rows).toEqual([["Function", "Headcount"], ["Trading", "[VERIFY: headcount for trading]"], ["Research", "9"]]);
  });
  it("only renames a strategy where it is named as one", () => {
    const [b] = renameStrategy([p("The Micro-Cap strategy buys micro-cap companies.")], "Micro-Cap", "Small-Cap Opportunities");
    expect(blocksToText([b!])).toBe("The Small-Cap Opportunities strategy buys micro-cap companies.");
  });
  it("cuts at sentence boundaries", () => {
    expect(blocksToText(fitLimits([p("One two three. Four five six. Seven eight nine.")], { words: 7 }))).toBe("One two three. Four five six.");
  });
});
