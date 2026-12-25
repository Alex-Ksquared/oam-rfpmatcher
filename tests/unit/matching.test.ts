import { describe, expect, it } from "vitest";
import { embeddingProvider } from "@/server/matching/embeddings";
import { boost, rrf } from "@/server/matching/fusion";
import { questionParts, rerankLocal, type RerankCandidate } from "@/server/matching/rerank-local";
import { finalScore, isExact, rawScore } from "@/server/matching/scoring";

describe("rank fusion", () => {
  it("adds 1 / (60 + rank) for each list", () => {
    const scores = rrf([["a", "b"], ["b", "c"]]);
    expect(scores.get("a")).toBeCloseTo(1 / 61);
    expect(scores.get("b")).toBeCloseTo(1 / 62 + 1 / 61);
    expect([...scores].sort((x, y) => y[1] - x[1])[0]![0]).toBe("b");
  });
  it("prefers the same strategy and category without removing anything", () => {
    const none = boost(1, { sameStrategy: false, firmWide: false, sameCategory: false });
    const firm = boost(1, { sameStrategy: false, firmWide: true, sameCategory: false });
    const same = boost(1, { sameStrategy: true, firmWide: false, sameCategory: true });
    expect(none).toBe(1);
    expect(firm).toBeGreaterThan(none);
    expect(same).toBeGreaterThan(firm);
  });
});

describe("displayed score", () => {
  const curve = [{ raw: 0.2, calibrated: 0.2 }, { raw: 0.9, calibrated: 0.9 }, { raw: 1, calibrated: 1 }];
  const plain = { exact: false, strategyDiffers: false, strategySpecific: false };
  it("weights the four inputs 45, 30, 15 and 10", () => {
    expect(rawScore({ intentOverlap: 1, coverage: 0, strategyFit: 0, retrievalSimilarity: 0 })).toBeCloseTo(0.45);
    expect(rawScore({ intentOverlap: 0, coverage: 1, strategyFit: 1, retrievalSimilarity: 1 })).toBeCloseTo(0.55);
    expect(rawScore({ intentOverlap: 5, coverage: NaN, strategyFit: -1, retrievalSimilarity: 0 })).toBeCloseTo(0.45);
  });
  it("gives 100 only to identical wording", () => {
    expect(isExact("Describe your  sell discipline.", "describe your sell discipline")).toBe(true);
    expect(isExact("Describe your sell discipline.", "What is your sell discipline?")).toBe(false);
    expect(finalScore({ ...plain, raw: 0.4, exact: true }, curve).scorePct).toBe(100);
    expect(finalScore({ ...plain, raw: 1 }, curve).scorePct).toBe(99);
  });
  it("caps strategy-specific answers from another strategy at 95", () => {
    expect(finalScore({ raw: 1, exact: true, strategyDiffers: true, strategySpecific: true }, curve).scorePct).toBe(95);
    expect(finalScore({ raw: 1, exact: true, strategyDiffers: true, strategySpecific: false }, curve).scorePct).toBe(100);
  });
  it("is repeatable", () => {
    const input = { ...plain, raw: 0.7312 };
    expect(finalScore(input, curve)).toEqual(finalScore(input, curve));
  });
});

describe("local ratings", () => {
  const candidate = (id: string, questionText: string, answerText = "", over: Partial<RerankCandidate> = {}): RerankCandidate => ({ id, questionText, answerText, strategyName: "Small-Cap Opportunities", relation: "same", ...over });
  const ask = (questionText: string, subQuestions: { label: string; text: string }[] = []) => ({ questionText, subQuestions, strategyName: "Small-Cap Opportunities" });

  it("rates a paraphrase above a related question above an unrelated one", () => {
    const [same, related, other] = rerankLocal(ask("Describe your sell discipline."), [
      candidate("1", "What would cause you to sell a holding?", "A position is sold when the thesis weakens."),
      candidate("2", "Describe your investment process.", "The process starts with a screen."),
      candidate("3", "Describe insurance coverage carried by the firm.", "The firm carries errors and omissions insurance."),
    ]);
    expect(same!.intentOverlap).toBeGreaterThan(related!.intentOverlap);
    expect(related!.intentOverlap).toBeGreaterThanOrEqual(other!.intentOverlap);
    expect(other!.intentOverlap).toBeLessThan(0.3);
  });
  it("lowers coverage and names the lettered part a match leaves out", () => {
    const parts = [{ label: "(a)", text: "Describe your sell discipline." }, { label: "(b)", text: "Describe insurance coverage carried by the firm." }];
    const match = candidate("1", "Describe your sell discipline.", "A position is sold when the thesis weakens.");
    const [whole] = rerankLocal(ask("Describe your sell discipline."), [match]);
    const [split] = rerankLocal(ask("Answer each part.", parts), [match]);
    expect(split!.coverage).toBeLessThan(whole!.coverage);
    expect(split!.scopeGaps).toEqual([expect.stringMatching(/^\(b\).*insurance/)]);
  });
  it("separates extra requests from directions about how to respond", () => {
    expect(questionParts(ask("Provide a history of the firm, including the year founded and any name changes. Complete the table below.")).map((x) => x.text)).toEqual(["Provide a history of the firm", "the year founded", "any name changes."]);
  });
  it("does not confuse words shared by unrelated topics", () => {
    const [m] = rerankLocal(ask("Describe your process from idea generation through portfolio inclusion."), [candidate("1", "Describe your commitment to diversity, equity, and inclusion.")]);
    expect(m!.intentOverlap).toBeLessThan(0.3);
  });
});

describe("local embeddings", () => {
  const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);
  it("are repeatable unit vectors that put paraphrases closer than unrelated questions", async () => {
    const texts = ["Describe your sell discipline.", "What would cause you to sell a holding?", "Describe insurance coverage carried by the firm."];
    const [a, b, c] = await embeddingProvider().embed(texts, "query");
    expect((await embeddingProvider().embed(texts, "query"))[0]).toEqual(a);
    expect(cosine(a!, a!)).toBeCloseTo(1);
    expect(cosine(a!, b!)).toBeGreaterThan(cosine(a!, c!));
  });
});
