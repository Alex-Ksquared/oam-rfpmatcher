import { describe, expect, it } from "vitest";
import { detectStructure } from "@/server/ingest/structure";
import type { SourceBlock } from "@/lib/types";

const block = (index: number, text: string, extra: Partial<SourceBlock> = {}): SourceBlock => ({ index, kind: "paragraph", text, ...extra });

describe("question headers numbered without a period", () => {
  it("reads them when styled, and leaves bare numbers in answers alone", () => {
    const { questions } = detectStructure([
      block(0, "I. Firm", { kind: "heading", level: 1 }),
      block(1, "1  Describe the firm.", { shaded: true, bold: true }), block(2, "The Firm is independent."),
      block(3, "2  Is the firm registered?", { shaded: true, bold: true }), block(4, "Yes."), block(5, "3 Describe is how this odd answer paragraph starts."),
      block(6, "3  Provide a staff table.", { shaded: true, bold: true }), block(7, "See below."),
    ], "bank");
    expect(questions.map((q) => [q.questionNumber, q.questionText])).toEqual([["1", "Describe the firm."], ["2", "Is the firm registered?"], ["3", "Provide a staff table."]]);
  });
});
