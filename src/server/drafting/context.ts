import type { Block, Freshness, Limits, MatchBand, ResponseType, SubQuestion } from "@/lib/types";

/** Firm statements supplied as verified in the product brief. Everything else must come from a fact or a match. */
export const FIRM_CONTEXT = {
  identity: "Oberweis Asset Management is an independent institutional equity manager specializing in micro-cap and small-cap growth and in international and global small-cap growth.",
  offices: "The Firm is headquartered in suburban Chicago and has offices in Hong Kong and the United Kingdom.",
  process: "Stock selection follows the Oberweis Aperture, an eight-part filter covering unrecognized revenue growth, unrecognized earnings growth, sustainability, operating leverage, valuation, a timely catalyst, an inflection point of change, and limited analyst coverage.",
};

export type DraftMatch = {
  rank: number; pairId: string; scorePct: number; band: MatchBand; questionText: string; blocks: Block[]; markdown: string; sourceTitle: string; strategyName: string;
  relation: "same" | "firm_wide" | "different"; asOfDate: string | null; freshness: Freshness; approved: boolean; gaps: string[]; rationale: string;
};
export type DraftFact = { id: string; key: string; label: string; value: string; unit: string | null; asOfDate: string | null; strategyId: string | null; verified: boolean; reason: string | null; forDisclosure: boolean };
export type DraftQuestion = {
  questionNumber: string; questionText: string; subQuestions: SubQuestion[]; instructions: string | null; limits: Limits; responseType: ResponseType; templateBlocks: Block[]; sectionPath: string[]; category: string;
};
export type DraftContext = {
  question: DraftQuestion; matches: DraftMatch[]; facts: DraftFact[]; strategyName: string; prospect: string; disclosures: string;
  /** Prospects and consultants from past documents. Their names never belong in a new answer. */
  clientNames: string[];
};
/** Matches at or above the partial band are safe to build on. Weaker ones are shown to the writer but not reused. */
export const usable = (m: DraftMatch): boolean => m.scorePct >= 60;
/** Only these may supply figures. */
export const figuresTrusted = (m: DraftMatch): boolean => m.approved && m.freshness === "Fresh";
