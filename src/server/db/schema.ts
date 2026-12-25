import { sql } from "drizzle-orm";
import {
  boolean, customType, date, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, vector,
} from "drizzle-orm/pg-core";
import type {
  AnswerOrigin, Block, Brand, CalibrationPoint, Checklist, ComplianceStatus, DocumentKind, DocumentType, ExportDefaults, ExportFormat, ExportMode,
  ExportNarrative, JobStatus, Limits, LimitStatus, MatchBand, ProjectStatus, QuestionStatus, RerankFeatures, ResponseType, RetrievalScores, Role, SourceBlock, SourceUsed, SubQuestion,
} from "@/lib/types";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const EMBEDDING_DIM = 1024;

// ── Access ────────────────────────────────────────────────────────────────
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role").$type<Role>().notNull().default("contributor"),
  passwordHash: text("password_hash"),
  ssoSubject: text("sso_subject"),
  status: text("status").$type<"active" | "disabled">().notNull().default("active"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** Entries are a full email address, or a domain written as "@example.com". */
export const allowlist = pgTable("allowlist", {
  id: id(),
  pattern: text("pattern").notNull().unique(),
  note: text("note"),
  defaultRole: text("default_role").$type<Role>().notNull().default("contributor"),
  createdAt: createdAt(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const loginTokens = pgTable("login_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  stalenessDays: integer("staleness_days").notNull().default(90),
  maxUploadMb: integer("max_upload_mb").notNull().default(50),
  brand: jsonb("brand").$type<Brand>().notNull(),
  exportDefaults: jsonb("export_defaults").$type<ExportDefaults>().notNull(),
  updatedAt: updatedAt(),
});

export const strategies = pgTable("strategies", {
  id: id(),
  name: text("name").notNull().unique(),
  benchmarkLabel: text("benchmark_label"),
  isFirmWide: boolean("is_firm_wide").notNull().default(false),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

// ── Documents and staging ─────────────────────────────────────────────────
export const sourceDocuments = pgTable("source_documents", {
  id: id(),
  kind: text("kind").$type<DocumentKind>().notNull(),
  batchId: uuid("batch_id"),
  docType: text("doc_type").$type<DocumentType>().notNull().default("rfp_response"),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  byteSize: integer("byte_size").notNull().default(0),
  storageKey: text("storage_key").notNull(),
  title: text("title").notNull(),
  prospect: text("prospect"),
  consultant: text("consultant"),
  rfpId: text("rfp_id"),
  strategyId: uuid("strategy_id").references(() => strategies.id),
  customStrategy: text("custom_strategy"),
  asOfDate: date("as_of_date"),
  dueDate: date("due_date"),
  contact: text("contact"),
  blocks: jsonb("blocks").$type<SourceBlock[]>(),
  warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
  isSample: boolean("is_sample").notNull().default(false),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  parseStatus: text("parse_status").$type<"uploaded" | "parsing" | "parsed" | "failed" | "committed">().notNull().default("uploaded"),
  parseError: text("parse_error"),
  createdAt: createdAt(),
}, (t) => [index("source_documents_batch_idx").on(t.batchId)]);

export const stagingPairs = pgTable("staging_pairs", {
  id: id(),
  batchId: uuid("batch_id").notNull(),
  sourceDocumentId: uuid("source_document_id").notNull().references(() => sourceDocuments.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull(),
  sectionPath: jsonb("section_path").$type<string[]>().notNull().default([]),
  questionNumber: text("question_number").notNull().default(""),
  questionText: text("question_text").notNull(),
  answerBlocks: jsonb("answer_blocks").$type<Block[]>().notNull().default([]),
  limits: jsonb("limits").$type<Limits>().notNull().default({}),
  responseType: text("response_type").$type<ResponseType>().notNull().default("narrative"),
  metadata: jsonb("metadata").$type<{ category?: string; strategyId?: string | null; asOfDate?: string | null; page?: number | null; ownerId?: string | null; flags?: string[]; sourceRange?: [number, number]; /** Reasons the answer is time-sensitive, after Claude checked the pattern matches. */ timeSensitive?: string[] }>().notNull().default({}),
  confidence: doublePrecision("confidence").notNull().default(0.5),
  reviewState: text("review_state").$type<"pending" | "accepted" | "dropped" | "committed">().notNull().default("pending"),
  createdAt: createdAt(),
}, (t) => [index("staging_batch_idx").on(t.batchId, t.orderIndex)]);

// ── Bank ──────────────────────────────────────────────────────────────────
export const qaPairs = pgTable("qa_pairs", {
  id: id(),
  sourceDocumentId: uuid("source_document_id").references(() => sourceDocuments.id),
  sectionPath: jsonb("section_path").$type<string[]>().notNull().default([]),
  questionNumber: text("question_number").notNull().default(""),
  questionText: text("question_text").notNull(),
  answerMarkdown: text("answer_markdown").notNull(),
  answerBlocks: jsonb("answer_blocks").$type<Block[]>().notNull(),
  strategyId: uuid("strategy_id").references(() => strategies.id),
  customStrategy: text("custom_strategy"),
  category: text("category").notNull().default("Other"),
  asOfDate: date("as_of_date"),
  sourcePage: integer("source_page"),
  ownerId: uuid("owner_id").references(() => users.id),
  complianceStatus: text("compliance_status").$type<ComplianceStatus>().notNull().default("Needs Refresh"),
  /** Reasons the answer is time-sensitive. Freshness itself is computed at read time from as_of_date. */
  stalenessReasons: jsonb("staleness_reasons").$type<string[]>().notNull().default([]),
  version: integer("version").notNull().default(1),
  canonicalPairId: uuid("canonical_pair_id"),
  searchTsv: tsvector("search_tsv").generatedAlwaysAs(
    sql`setweight(to_tsvector('english', "question_text"), 'A') || setweight(to_tsvector('english', left("answer_markdown", 100000)), 'C')`,
  ),
  embedding: vector("embedding", { dimensions: EMBEDDING_DIM }),
  embeddingModel: text("embedding_model"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("qa_pairs_tsv_idx").using("gin", t.searchTsv),
  index("qa_pairs_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  index("qa_pairs_status_idx").on(t.complianceStatus),
]);

export const qaPairVersions = pgTable("qa_pair_versions", {
  id: id(),
  pairId: uuid("pair_id").notNull().references(() => qaPairs.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  editedBy: uuid("edited_by").references(() => users.id),
  editedAt: timestamp("edited_at", { withTimezone: true }).notNull().defaultNow(),
  changeNote: text("change_note"),
}, (t) => [uniqueIndex("qa_pair_versions_unique").on(t.pairId, t.version)]);

export const savedFilters = pgTable("saved_filters", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  query: text("query").notNull(),
  createdAt: createdAt(),
});

export const firmFacts = pgTable("firm_facts", {
  id: id(),
  key: text("key").notNull(),
  label: text("label").notNull(),
  value: text("value").notNull(),
  unit: text("unit"),
  asOfDate: date("as_of_date"),
  strategyId: uuid("strategy_id").references(() => strategies.id),
  source: text("source"),
  /** Client names and similar facts may only be used in drafts when this is true. */
  approvedForDisclosure: boolean("approved_for_disclosure").notNull().default(true),
  approvedBy: uuid("approved_by").references(() => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  isPlaceholder: boolean("is_placeholder").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("firm_facts_key_idx").on(t.key)]);

/** Approved boilerplate: disclosures, transmittal letter template, certification statement. */
export const boilerplate = pgTable("boilerplate", {
  key: text("key").primaryKey(),
  label: text("label").notNull(),
  blocks: jsonb("blocks").$type<Block[]>().notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: updatedAt(),
});

// ── RFP projects ──────────────────────────────────────────────────────────
export const rfpProjects = pgTable("rfp_projects", {
  id: id(),
  sourceDocumentId: uuid("source_document_id").notNull().references(() => sourceDocuments.id),
  title: text("title").notNull(),
  prospect: text("prospect").notNull().default(""),
  rfpId: text("rfp_id"),
  strategyId: uuid("strategy_id").references(() => strategies.id),
  customStrategy: text("custom_strategy"),
  dueDate: date("due_date"),
  submissionContact: text("submission_contact"),
  status: text("status").$type<ProjectStatus>().notNull().default("extracting"),
  ownerId: uuid("owner_id").references(() => users.id),
  /** Editable letter, summary and sign-off text that surround the questionnaire in exports. */
  narrative: jsonb("narrative").$type<ExportNarrative>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const rfpQuestions = pgTable("rfp_questions", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => rfpProjects.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull(),
  sectionPath: jsonb("section_path").$type<string[]>().notNull().default([]),
  questionNumber: text("question_number").notNull().default(""),
  questionText: text("question_text").notNull(),
  subQuestions: jsonb("sub_questions").$type<SubQuestion[]>().notNull().default([]),
  instructions: text("instructions"),
  limits: jsonb("limits").$type<Limits>().notNull().default({}),
  responseType: text("response_type").$type<ResponseType>().notNull().default("narrative"),
  /** Blank form the prospect supplied inside the question, usually a table to fill in. */
  templateBlocks: jsonb("template_blocks").$type<Block[]>().notNull().default([]),
  category: text("category").notNull().default("Other"),
  confidence: doublePrecision("confidence").notNull().default(0.5),
  flags: jsonb("flags").$type<string[]>().notNull().default([]),
  status: text("status").$type<QuestionStatus>().notNull().default("Unreviewed"),
  assigneeId: uuid("assignee_id").references(() => users.id),
  matchState: text("match_state").$type<"none" | "queued" | "matched" | "preliminary">().notNull().default("none"),
  noStrongMatch: boolean("no_strong_match").notNull().default(false),
}, (t) => [index("rfp_questions_project_idx").on(t.projectId, t.orderIndex)]);

export const matches = pgTable("matches", {
  id: id(),
  rfpQuestionId: uuid("rfp_question_id").notNull().references(() => rfpQuestions.id, { onDelete: "cascade" }),
  qaPairId: uuid("qa_pair_id").notNull().references(() => qaPairs.id, { onDelete: "cascade" }),
  rank: integer("rank").notNull(),
  retrievalScores: jsonb("retrieval_scores").$type<RetrievalScores>().notNull(),
  rerankFeatures: jsonb("rerank_features").$type<RerankFeatures>(),
  scorePct: integer("score_pct").notNull(),
  band: text("band").$type<MatchBand>().notNull(),
  rationale: text("rationale").notNull().default(""),
  gaps: jsonb("gaps").$type<string[]>().notNull().default([]),
  preliminary: boolean("preliminary").notNull().default(false),
  scoringVersion: text("scoring_version").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("matches_rank_unique").on(t.rfpQuestionId, t.rank)]);

export const answers = pgTable("answers", {
  id: id(),
  rfpQuestionId: uuid("rfp_question_id").notNull().unique().references(() => rfpQuestions.id, { onDelete: "cascade" }),
  contentMarkdown: text("content_markdown").notNull().default(""),
  contentBlocks: jsonb("content_blocks").$type<Block[]>().notNull().default([]),
  origin: text("origin").$type<AnswerOrigin>().notNull().default("manual"),
  wordCount: integer("word_count").notNull().default(0),
  limitStatus: jsonb("limit_status").$type<LimitStatus>().notNull(),
  verifyMarkers: jsonb("verify_markers").$type<string[]>().notNull().default([]),
  sourcesUsed: jsonb("sources_used").$type<SourceUsed[]>().notNull().default([]),
  reviewerNotes: text("reviewer_notes"),
  version: integer("version").notNull().default(1),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: updatedAt(),
});

export const answerVersions = pgTable("answer_versions", {
  id: id(),
  answerId: uuid("answer_id").notNull().references(() => answers.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  contentBlocks: jsonb("content_blocks").$type<Block[]>().notNull(),
  origin: text("origin").$type<AnswerOrigin>().notNull(),
  sourcesUsed: jsonb("sources_used").$type<SourceUsed[]>().notNull().default([]),
  reviewerNotes: text("reviewer_notes"),
  label: text("label"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("answer_versions_unique").on(t.answerId, t.version)]);

export const questionStatusEvents = pgTable("question_status_events", {
  id: id(),
  rfpQuestionId: uuid("rfp_question_id").notNull().references(() => rfpQuestions.id, { onDelete: "cascade" }),
  fromStatus: text("from_status").$type<QuestionStatus>().notNull(),
  toStatus: text("to_status").$type<QuestionStatus>().notNull(),
  reason: text("reason"),
  userId: uuid("user_id").references(() => users.id),
  createdAt: createdAt(),
});

export const comments = pgTable("comments", {
  id: id(),
  rfpQuestionId: uuid("rfp_question_id").notNull().references(() => rfpQuestions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id),
  body: text("body").notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const exportsTable = pgTable("exports", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => rfpProjects.id, { onDelete: "cascade" }),
  format: text("format").$type<ExportFormat>().notNull(),
  mode: text("mode").$type<ExportMode>().notNull(),
  filename: text("filename").notNull(),
  storageKey: text("storage_key").notNull(),
  byteSize: integer("byte_size").notNull().default(0),
  checklistSnapshot: jsonb("checklist_snapshot").$type<Checklist>(),
  overrideBy: uuid("override_by").references(() => users.id),
  overrideReason: text("override_reason"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
});

// ── Operations ────────────────────────────────────────────────────────────
export const jobs = pgTable("jobs", {
  id: id(),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").$type<JobStatus>().notNull().default("queued"),
  progress: doublePrecision("progress").notNull().default(0),
  message: text("message"),
  result: jsonb("result").$type<Record<string, unknown>>(),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  error: text("error"),
  runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [index("jobs_queue_idx").on(t.status, t.runAfter)]);

/** Tokens and cost only. Prompt and document content are never written here. */
export const usageLog = pgTable("usage_log", {
  id: id(),
  userId: uuid("user_id").references(() => users.id),
  purpose: text("purpose").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
  costUsd: doublePrecision("cost_usd").notNull().default(0),
  createdAt: createdAt(),
});

export const auditLog = pgTable("audit_log", {
  id: id(),
  userId: uuid("user_id").references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index("audit_log_created_idx").on(t.createdAt)]);

export const calibrations = pgTable("calibrations", {
  version: text("version").primaryKey(),
  points: jsonb("points").$type<CalibrationPoint[]>().notNull(),
  ece: doublePrecision("ece").notNull(),
  sampleSize: integer("sample_size").notNull(),
  report: jsonb("report").$type<Record<string, unknown>>().notNull().default({}),
  active: boolean("active").notNull().default(false),
  createdAt: createdAt(),
});
