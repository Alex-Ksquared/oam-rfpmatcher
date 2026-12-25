import { describe, expect, it } from "vitest";
import { blocksToMarkdown, markdownToBlocks } from "@/lib/blocks";
import { detectLimits, limitStatus } from "@/lib/limits";
import { bandFor } from "@/lib/score";
import { detectTimeSensitive, freshnessOf } from "@/lib/staleness";
import { countSentences, countWords, normalizeText } from "@/lib/text";
import type { Block } from "@/lib/types";
import { factVerification, findVerifyMarkers, verifyMarker } from "@/lib/verify";

describe("limits", () => {
  it.each([
    ["Please answer in 5 sentences or less.", { sentences: 5 }],
    ["Describe your process (no more than 250 words).", { words: 250 }],
    ["Response must not exceed 1,500 characters", { chars: 1500 }],
    ["Maximum: 200 words", { words: 200 }],
    ["In three (3) sentences or fewer, explain", { sentences: 3 }],
    ["250-word limit", { words: 250 }],
    ["Limit your response to 100 words and 4 sentences maximum", { words: 100, sentences: 4 }],
    ["Describe the words you use with clients over 5 years", {}],
  ])("%s", (input, expected) => expect(detectLimits(input)).toEqual(expected));
  it("reports what is over", () => {
    const s = limitStatus([{ type: "paragraph", runs: [{ text: "One two three. Four five." }] }], { words: 4, sentences: 2 });
    expect(s).toMatchObject({ words: 5, sentences: 2, over: true, messages: ["5 of 4 words"] });
  });
});

describe("counting", () => {
  it("counts words and sentences", () => {
    expect(countWords("The Firm's micro-cap process — since 2001 — uses 8 parts.")).toBe(9);
    expect(countSentences("Oberweis Asset Management, Inc. is independent. It invests in the U.S. and abroad! Why?")).toBe(3);
    expect(countSentences("First line without a stop\nSecond line.")).toBe(2);
  });
  it("normalizes questions", () => expect(normalizeText("  Describe the firm’s  sell discipline?")).toBe(normalizeText("Describe the firm's sell discipline")));
});

describe("blocks", () => {
  const blocks: Block[] = [
    { type: "paragraph", runs: [{ text: "Plain " }, { text: "bold", bold: true }, { text: " and 2 * 3 " }, { text: "italic", italic: true }] },
    { type: "list", ordered: false, items: [{ level: 0, runs: [{ text: "one" }] }, { level: 1, runs: [{ text: "nested" }] }, { level: 0, runs: [{ text: "two" }] }] },
    { type: "list", ordered: true, items: [{ level: 0, runs: [{ text: "first" }] }, { level: 0, runs: [{ text: "second" }] }] },
    { type: "table", header: true, rows: [["Role", "Count"], ["Analysts | juniors", "4"], ["Traders\ndesk", ""]] },
    { type: "table", header: false, rows: [["a", "b"]] },
    { type: "paragraph", runs: [{ text: "1. not a list" }] },
  ];
  it("round-trips through markdown", () => expect(markdownToBlocks(blocksToMarkdown(blocks))).toEqual(blocks));
  it("leaves snake_case and VERIFY markers alone", () => expect(markdownToBlocks("firm_aum_total is [VERIFY: firm AUM]")).toEqual([{ type: "paragraph", runs: [{ text: "firm_aum_total is [VERIFY: firm AUM]" }] }]));
});

describe("staleness", () => {
  const now = new Date("2026-06-30T12:00:00Z");
  it("detects time-sensitive content", () => {
    expect(detectTimeSensitive("Firm AUM was $900 million as of 3/31/2025.")).toEqual(expect.arrayContaining(["AUM or asset figures", "currency amounts", "an as-of date"]));
    expect(detectTimeSensitive("We sell when the growth thesis is broken.")).toEqual([]);
  });
  it.each([["2026-06-01", "Fresh"], ["2026-05-01", "Aging"], ["2026-04-01", "Aging"], ["2026-03-31", "Stale"], [null, "Stale"]])("%s is %s at 90 days", (date, expected) =>
    expect(freshnessOf(date, ["currency amounts"], 90, now)).toBe(expected));
  it("never expires evergreen text", () => expect(freshnessOf("2010-01-01", [], 90, now)).toBe("Fresh"));
});

describe("verify", () => {
  it("finds both marker styles", () => expect(findVerifyMarkers(`AUM ${verifyMarker("firm [AUM]")} at [EXAMPLE / VERIFY]`)).toEqual(["[VERIFY: firm AUM]", "[EXAMPLE / VERIFY]"]));
  it("treats placeholder, unapproved and old facts as unverified", () => {
    const now = new Date("2026-06-30T00:00:00Z");
    const good = { value: "12", asOfDate: "2026-06-01", isPlaceholder: false, approvedAt: now };
    expect(factVerification(good, 90, now).verified).toBe(true);
    expect(factVerification({ ...good, value: "12 [EXAMPLE / VERIFY]" }, 90, now).verified).toBe(false);
    expect(factVerification({ ...good, approvedAt: null }, 90, now).verified).toBe(false);
    expect(factVerification({ ...good, asOfDate: "2026-01-01" }, 90, now).verified).toBe(false);
  });
});

it("assigns bands at their edges", () => expect([100, 96, 95, 80, 79, 60, 59, 0].map(bandFor)).toEqual(["exact", "exact", "strong", "strong", "partial", "partial", "weak", "weak"]));
