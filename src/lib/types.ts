// ── Structured content ────────────────────────────────────────────────────
export type Inline = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };
export type ParagraphBlock = { type: "paragraph"; runs: Inline[] };
export type ListBlock = { type: "list"; ordered: boolean; items: { level: number; runs: Inline[] }[] };
/** `header` is false when the first row is ordinary data. Every row has the same number of cells. */
export type TableBlock = { type: "table"; header: boolean; rows: string[][]; caption?: string };
export type Block = ParagraphBlock | ListBlock | TableBlock;

// ── Parsing ───────────────────────────────────────────────────────────────
/** Normalized stream shared by .docx, .pdf and pasted text. `index` is the position in the stream. */
export type SourceBlock = {
  index: number;
  kind: "heading" | "paragraph" | "list_item" | "table" | "page_break";
  text: string;
  page?: number;
  /** Heading level 1-6, or list nesting level from 0. */
  level?: number;
  /** Numbering label exactly as a reader sees it, for example "1.1", "(a)", "IV." */
  label?: string;
  ordered?: boolean;
  runs?: Inline[];
  bold?: boolean;
  shaded?: boolean;
  rows?: string[][];
};

export type Limits = { words?: number; chars?: number; sentences?: number };
export type LimitStatus = {
  words: number; chars: number; sentences: number;
  over: boolean;
  /** Human-readable reasons, for example "312 of 250 words". */
  messages: string[];
};
export type ResponseType = "narrative" | "yes_no" | "table" | "attachment";
export type SubQuestion = { label: string; text: string };

export type ExtractedQuestion = {
  sectionPath: string[];
  questionNumber: string;
  questionText: string;
  subQuestions: SubQuestion[];
  instructions: string | null;
  answerBlocks: Block[];
  /** Blank tables or forms supplied by the prospect. */
  templateBlocks: Block[];
  limits: Limits;
  responseType: ResponseType;
  category: Category;
  confidence: number;
  flags: string[];
  page: number | null;
  /** Inclusive range of SourceBlock indexes this item was read from. */
  sourceRange: [number, number];
};
export type CoverMetadata = {
  title?: string; prospect?: string; consultant?: string; rfpId?: string; strategyName?: string;
  asOfDate?: string; dueDate?: string; contact?: string; docType?: DocumentType;
};
export type ExtractionResult = { blocks: SourceBlock[]; questions: ExtractedQuestion[]; cover: CoverMetadata; warnings: string[] };

// ── Enumerations ──────────────────────────────────────────────────────────
export const ROLES = ["contributor", "reviewer", "compliance", "admin"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = { contributor: "Contributor", reviewer: "Reviewer / SME", compliance: "Compliance", admin: "Admin" };

export type DocumentKind = "bank" | "new_rfp";
export const DOCUMENT_TYPES = ["rfp_response", "ddq", "rfi"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = { rfp_response: "RFP response", ddq: "DDQ", rfi: "RFI" };

export const COMPLIANCE_STATUSES = ["Approved", "Needs Refresh", "Archived"] as const;
export type ComplianceStatus = (typeof COMPLIANCE_STATUSES)[number];
export const FRESHNESS = ["Fresh", "Aging", "Stale"] as const;
export type Freshness = (typeof FRESHNESS)[number];
export const QUESTION_STATUSES = ["Unreviewed", "Drafted", "Needs SME", "Approved"] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];
export type ProjectStatus = "extracting" | "extraction_failed" | "review" | "active" | "submitted" | "archived";
export type AnswerOrigin = "claude" | "match_verbatim" | "manual";
export type JobStatus = "queued" | "running" | "succeeded" | "failed";

export const CATEGORIES = [
  "Firm Overview & Organization", "Ownership", "Personnel & Staffing", "Investment Team & Biographies", "Investment Philosophy",
  "Investment Process & Research", "Portfolio Construction", "Risk Management & Risk Control", "Trading & Best Execution",
  "Operations & Client Servicing", "Compliance, Ethics & Regulatory", "Proxy Voting", "IT, Cybersecurity & Business Continuity",
  "Performance & GIPS", "Portfolio Characteristics", "Client Base & AUM", "Fees & Terms", "ESG / Responsible Investment", "DEI",
  "Legal & Disclosures", "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

// ── Matching ──────────────────────────────────────────────────────────────
export type MatchBand = "exact" | "strong" | "partial" | "weak";
export type RetrievalScores = { denseRank: number | null; lexicalRank: number | null; cosine: number; lexical: number; rrf: number; boosted: number; similarity: number };
export type RerankFeatures = { intentOverlap: number; coverage: number; strategyFit: number; scopeGaps: string[]; rationale: string; strategySpecific: boolean; exact: boolean; raw: number };
export type CalibrationPoint = { raw: number; calibrated: number };
/** One card in "Top 3 historical matches". */
export type MatchDTO = {
  id: string; rank: number; scorePct: number; band: MatchBand; rationale: string; gaps: string[]; preliminary: boolean;
  pair: {
    id: string; questionNumber: string; questionText: string; answerBlocks: Block[]; answerMarkdown: string; sectionPath: string[];
    sourceTitle: string; prospect: string | null; strategyName: string; category: string; asOfDate: string | null;
    complianceStatus: ComplianceStatus; freshness: Freshness; stalenessReasons: string[];
  };
};

// ── Drafting ──────────────────────────────────────────────────────────────
export type SourceUsed =
  | { kind: "pair"; pairId: string; label: string; howUsed: string; scorePct?: number; freshness?: Freshness }
  | { kind: "fact"; factId: string; label: string; howUsed: string; verified: boolean };
export type DraftControl =
  | { type: "generate" }
  | { type: "tighten"; words: number }
  | { type: "tailor"; strategy: string }
  | { type: "concise" }
  | { type: "detailed" }
  | { type: "adopt"; rank: 1 | 2 | 3 }
  | { type: "instruction"; text: string };

// ── Settings ──────────────────────────────────────────────────────────────
export type Brand = {
  primary: string; accent: string;
  /** Data URL of the uploaded PNG or JPEG logo. Null falls back to the typographic wordmark. */
  logo: string | null;
  bodyFont: string; headingFont: string;
  /** True until an admin confirms official OAM brand assets. */
  isPlaceholder: boolean;
};
export type ExportDefaults = { contactName: string; contactTitle: string; contactEmail: string; contactPhone: string; address: string; sectionPageBreaks: boolean; pageMarginInches: 1 | 0.8; appendices: AppendixKey[] };

// ── Exports ───────────────────────────────────────────────────────────────
export type ExportFormat = "docx" | "pdf" | "xlsx";
export type ExportMode = "client" | "internal";
export const APPENDICES = ["disclosures", "gips", "biographies", "form_adv", "attachments"] as const;
export type AppendixKey = (typeof APPENDICES)[number];
export const APPENDIX_LABELS: Record<AppendixKey, string> = {
  disclosures: "Firm disclosures", gips: "GIPS Report and performance", biographies: "Team biographies", form_adv: "Form ADV reference", attachments: "List of attachments",
};
export type ExportNarrative = {
  letter: { addressee: string; salutation: string; body: Block[]; signerName: string; signerTitle: string };
  executiveSummary: Block[];
  certification: { statement: Block[]; name: string; title: string };
};

export type ChecklistItem = {
  key: "verify" | "not_approved" | "over_limit" | "stale_sources" | "unanswered" | "fact_mismatch";
  label: string;
  /** What this item does to a client-ready export. */
  severity: "blocking" | "warning";
  entries: { questionId: string | null; questionNumber: string; detail: string }[];
};
export type Checklist = { items: ChecklistItem[]; clientReadyBlocked: boolean; blockingCount: number; warningCount: number };
