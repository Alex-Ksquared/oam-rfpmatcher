import type { DraftControl, ExportFormat, ExportMode, AppendixKey } from "@/lib/types";

export type JobPayloads = {
  /** Parse and extract. Bank documents land in staging; new RFPs become project questions. */
  ingest: { documentId: string };
  /** Embed bank pairs that have no embedding from the current provider. */
  embed: { pairIds?: string[] };
  /** Match questions. Without questionIds, every question in the project. `draft` queues drafting afterwards. */
  match: { projectId: string; questionIds?: string[]; draft?: boolean; /** Set on automatic retries after an outage. */ retry?: number };
  /** Draft answers. Without questionIds, every question that has no answer yet. */
  draft: { projectId: string; questionIds?: string[]; control?: DraftControl };
  export: { projectId: string; format: ExportFormat; mode: ExportMode; appendices: AppendixKey[]; overrideReason?: string };
};
export type JobType = keyof JobPayloads;

// Each module exports `run(payload, ctx)`.
export const handlers = {
  ingest: () => import("@/server/ingest/job"),
  embed: () => import("@/server/matching/embed-job"),
  match: () => import("@/server/matching/job"),
  draft: () => import("@/server/drafting/job"),
  export: () => import("@/server/export/job"),
} satisfies Record<JobType, () => Promise<{ run: unknown }>>;
