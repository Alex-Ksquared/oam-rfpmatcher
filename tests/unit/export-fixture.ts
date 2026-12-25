import { limitStatus } from "@/lib/limits";
import type { Block, Limits, QuestionStatus, SourceUsed } from "@/lib/types";
import { p } from "@/lib/blocks";
import { findVerifyMarkers } from "@/lib/verify";
import type { LoadedQuestion, ProjectBundle } from "@/server/export/load";

const LONG = "The Firm reviews each position against its original growth thesis on a scheduled basis and after every material company event. Analysts document the review and the portfolio manager signs off before any change in weight. ";
let n = 0;
export function question(over: Partial<LoadedQuestion> & { blocks?: Block[]; limits?: Limits; status?: QuestionStatus; sourcesUsed?: SourceUsed[] }): LoadedQuestion {
  const { blocks, sourcesUsed = [], ...rest } = over;
  n++;
  const limits = over.limits ?? {};
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, orderIndex: n, sectionPath: ["I. Summary Information"], number: String(n), text: `Question ${n}?`, subQuestions: [], instructions: null, limits,
    responseType: "narrative", templateBlocks: [], status: "Approved", assignee: "Riley Reviewer", noStrongMatch: false, openComments: 0,
    matches: [{ rank: 1, scorePct: 87, sourceTitle: "SECRET-SOURCE Consultant DDQ", asOfDate: "2025-06-30", preliminary: false }],
    answer: blocks ? { blocks, origin: "claude", version: 1, limitStatus: limitStatus(blocks, limits), verifyMarkers: findVerifyMarkers(blocks), sourcesUsed, reviewerNotes: "SECRET-NOTE check with trading", updatedBy: "Riley Reviewer", updatedAt: new Date("2026-06-30T15:00:00Z") } : null,
    ...rest,
  };
}
export function fixture(questions: LoadedQuestion[] = sampleQuestions()): ProjectBundle {
  const clean = { contactName: "Sample Contact", contactTitle: "Institutional Services", contactEmail: "sample@oberweis.net", contactPhone: "555-0100", address: "Suburban Chicago, Illinois", sectionPageBreaks: true, pageMarginInches: 1 as const, appendices: ["disclosures" as const] };
  return {
    project: { id: "p", title: "Institutional Small-Cap Growth Manager Search", prospect: "Lakefront Teachers’ Pension & Relief Fund (Sample)", rfpId: "LTPF-2026-014", strategy: "Small-Cap Opportunities", dueDate: "2027-01-29", submissionContact: null },
    questions, facts: [], pairs: {},
    narrative: {
      letter: { addressee: "Lakefront Teachers’ Pension & Relief Fund (Sample)\nInvestment Committee", salutation: "Dear Members of the Selection Committee:", body: [p("Oberweis Asset Management is pleased to submit the enclosed response."), p("The undersigned is authorized to submit this response on behalf of the Firm.")], signerName: "Sample Signer", signerTitle: "Sample Title" },
      executiveSummary: [p(LONG.repeat(2)), p("The Oberweis Aperture is an **eight-part filter**.")],
      certification: { statement: [p("The undersigned certifies that the information is accurate.")], name: "Sample Signer", title: "Sample Title" },
    },
    boilerplate: { disclosures: [p("Sample disclosure text.")], gips: [p("Sample GIPS text [EXAMPLE / VERIFY]")] },
    settings: { id: 1, stalenessDays: 90, maxUploadMb: 50, brand: { primary: "#1F2A44", accent: "#8C8279", logo: null, bodyFont: "Georgia", headingFont: "Georgia", isPlaceholder: true }, exportDefaults: clean, updatedAt: new Date() },
  };
}
export function sampleQuestions(): LoadedQuestion[] {
  n = 0;
  const table: Block = { type: "table", header: true, caption: "Personnel by function (sample data)", rows: [["Function", "Location", "Headcount", "Average tenure (years)"], ["Portfolio management", "Chicago", "4", "12.5"], ["Research analysts", "Chicago; Hong Kong; United Kingdom", "11", "7.0"], ["Trading", "Chicago", "3", "9.2"], ["Compliance and operations", "Chicago", "8", "6.4"]] };
  const long: Block = { type: "table", header: true, rows: [["Holding", "Rationale", "Weight"], ...Array.from({ length: 45 }, (_, i) => [`Sample holding ${i + 1}`, LONG.slice(0, 60 + (i % 5) * 25), `${(3 - i * 0.05).toFixed(2)}%`])] };
  return [
    question({ number: "1", text: "State the full legal name of the firm and the product proposed.", blocks: [p("The legal name is Oberweis Asset Management, Inc. <script>alert(1)</script> & the product is Small-Cap Opportunities.")] }),
    question({ number: "2", text: "Provide a summary of the firm’s qualifications. (5 sentences or less)", limits: { sentences: 5 }, blocks: [p(LONG.repeat(2))] }),
    ...Array.from({ length: 6 }, (_, i) => question({ sectionPath: ["III. Firm Information", "A. Organization"], number: `1.${i + 5}`, text: "Describe the firm’s ownership and any changes over the past five years.", subQuestions: [{ label: "(a)", text: "Current ownership" }, { label: "(b)", text: "Planned changes" }], blocks: [p(LONG.repeat(2 + (i % 3))), { type: "list", ordered: i % 2 === 0, items: [{ level: 0, runs: [{ text: "First point about ownership that is long enough to wrap onto a second line in the printed document so hanging indents can be checked." }] }, { level: 1, runs: [{ text: "Nested detail" }] }, { level: 0, runs: [{ text: "Second point" }] }] }, p(LONG)] })),
    question({ sectionPath: ["III. Firm Information", "B. Personnel"], number: "1.10", text: "Complete the table below showing personnel by function.", responseType: "table", blocks: [p("The table below shows personnel by function."), table] }),
    question({ sectionPath: ["III. Firm Information", "B. Personnel"], number: "2.3(a)", text: "Provide an organizational chart.", responseType: "attachment", blocks: [p("The chart is provided as an attachment.")] }),
    question({ sectionPath: ["VIII. Portfolio Construction & Risk Management"], number: "1", text: "List all holdings.", status: "Drafted", noStrongMatch: true, blocks: [long, p("Total assets were [VERIFY: strategy AUM as of latest quarter-end].")] }),
    question({ sectionPath: ["VIII. Portfolio Construction & Risk Management"], number: "2", text: "Describe the sell discipline in full.", blocks: Array.from({ length: 14 }, () => p(LONG.repeat(3))) }),
    question({ sectionPath: ["X. Fees"], number: "1", text: "State the proposed fee.", status: "Unreviewed", matches: [] }),
  ];
}
