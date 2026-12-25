import { describe, expect, it } from "vitest";
import { p } from "@/lib/blocks";
import { figureMismatches } from "@/server/export/figures";
import type { LoadedFact } from "@/server/export/load";
import { assertExportAllowed } from "@/server/export/service";
import { buildChecklist } from "@/server/rfps/checklist";
import { fixture, question } from "./export-fixture";

const now = new Date("2026-12-01T12:00:00Z");
const fact = (over: Partial<LoadedFact>): LoadedFact => ({ id: "f1", key: "firm_aum", label: "Firm AUM", value: "$900 million", unit: null, asOfDate: "2026-11-30", strategyName: null, isPlaceholder: false, approvedAt: now, ...over });
const item = (c: ReturnType<typeof buildChecklist>, key: string) => c.items.find((i) => i.key === key)!;

describe("compliance checklist", () => {
  it("passes a clean response", () => {
    const c = buildChecklist(fixture([question({ blocks: [p("A complete answer.")] })]), { appendices: ["disclosures"] }, now);
    expect(c).toMatchObject({ clientReadyBlocked: false, blockingCount: 0, warningCount: 0 });
  });
  it("blocks on markers, approval and limits, and warns on the rest", () => {
    const c = buildChecklist(fixture([
      question({ number: "1.10", blocks: [p("AUM is [VERIFY: firm AUM].")] }),
      question({ status: "Needs SME", blocks: [p("Fine.")] }),
      question({ limits: { sentences: 1 }, blocks: [p("One. Two. Three.")] }),
      question({ blocks: undefined }),
      question({ blocks: [p("Sourced.")], sourcesUsed: [{ kind: "fact", factId: "gone", label: "Firm AUM", howUsed: "Figure", verified: true }] }),
    ]), { appendices: [] }, now);
    expect(item(c, "verify").entries).toEqual([expect.objectContaining({ questionNumber: "1.10" })]);
    expect(item(c, "not_approved").entries).toHaveLength(1);
    expect(item(c, "over_limit").entries).toHaveLength(1);
    expect(item(c, "unanswered").entries).toHaveLength(1);
    expect(item(c, "stale_sources").entries).toHaveLength(1);
    expect(c).toMatchObject({ blockingCount: 3, warningCount: 2, clientReadyBlocked: true });
  });
  it("counts markers outside the answers, and only in chosen appendices", () => {
    const f = fixture([question({ blocks: [p("Fine.")] })]);
    f.narrative.letter.signerName = "[VERIFY: authorized signer]";
    f.settings.exportDefaults.contactPhone = "[EXAMPLE / VERIFY]";
    expect(item(buildChecklist(f, { appendices: [] }, now), "verify").entries).toHaveLength(2);
    expect(item(buildChecklist(f, { appendices: ["gips"] }, now), "verify").entries).toHaveLength(3);
  });
  it("lets only Compliance override, and only with a reason", () => {
    const blocked = buildChecklist(fixture(), { appendices: [] }, now);
    expect(() => assertExportAllowed(blocked, "client", { role: "compliance" })).toThrow(/blocked/);
    expect(() => assertExportAllowed(blocked, "client", { role: "compliance" }, "  ")).toThrow(/blocked/);
    expect(() => assertExportAllowed(blocked, "client", { role: "reviewer" }, "Deadline")).toThrow(/Only Compliance/);
    expect(assertExportAllowed(blocked, "client", { role: "compliance" }, "Deadline")).toEqual({ overridden: true });
    expect(assertExportAllowed(blocked, "internal", { role: "contributor" })).toEqual({ overridden: false });
  });
});

describe("figures against firm facts", () => {
  it("accepts agreement and rounding, flags a different figure", () => {
    expect(figureMismatches([p("Firm AUM was $900 million.")], [fact({})], 90, now)).toEqual([]);
    expect(figureMismatches([p("Total firm assets were $0.9 billion.")], [fact({})], 90, now)).toEqual([]);
    expect(figureMismatches([p("Firm AUM was $750 million.")], [fact({})], 90, now)[0]).toContain("$750 million");
  });
  it("flags a figure backed only by an unverified fact", () => {
    expect(figureMismatches([p("Firm AUM was $900 million.")], [fact({ isPlaceholder: true })], 90, now)[0]).toContain("not verified");
  });
  it("does not compare strategy assets with firm assets", () => {
    const strategy = fact({ id: "f2", key: "strategy_aum_small_cap", label: "Strategy AUM", value: "$200 million", strategyName: "Small-Cap Opportunities" });
    expect(figureMismatches([p("Small-Cap Opportunities had AUM of $200 million.")], [fact({}), strategy], 90, now)).toEqual([]);
  });
});
