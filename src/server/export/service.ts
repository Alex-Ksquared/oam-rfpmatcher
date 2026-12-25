import "server-only";
import { desc, eq } from "drizzle-orm";
import { can } from "@/lib/permissions";
import type { AppendixKey, Checklist, ExportFormat, ExportMode, ExportNarrative } from "@/lib/types";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { buildChecklist } from "@/server/rfps/checklist";
import { loadBundle, type ProjectBundle } from "./load";

/**
 * Decides whether an export may go ahead. The API calls it before queueing, and the job calls it again on the
 * content it is about to print, so an edit made in between cannot slip through.
 */
export function assertExportAllowed(checklist: Checklist, mode: ExportMode, user: Pick<CurrentUser, "role"> | null, overrideReason?: string): { overridden: boolean } {
  if (mode === "internal" || !checklist.clientReadyBlocked) return { overridden: false };
  if (!overrideReason?.trim()) throw new AppError("blocked", `Client-ready export is blocked by ${checklist.blockingCount} unresolved ${checklist.blockingCount === 1 ? "item" : "items"}.`, { checklist });
  if (!user || !can(user.role, "export.override")) throw new AppError("forbidden", "Only Compliance can override the checklist.");
  return { overridden: true };
}

export async function getChecklist(projectId: string, appendices: AppendixKey[]): Promise<{ bundle: ProjectBundle; checklist: Checklist }> {
  const bundle = await loadBundle(projectId);
  return { bundle, checklist: buildChecklist(bundle, { appendices }) };
}

export type ExportView = { id: string; format: ExportFormat; mode: ExportMode; filename: string; byteSize: number; createdBy: string | null; createdAt: string; overrideReason: string | null };
export async function listExports(projectId: string): Promise<ExportView[]> {
  const rows = await (await getDb()).select({ e: t.exportsTable, by: t.users.name }).from(t.exportsTable).leftJoin(t.users, eq(t.users.id, t.exportsTable.createdBy)).where(eq(t.exportsTable.projectId, projectId)).orderBy(desc(t.exportsTable.createdAt)).limit(50);
  return rows.map(({ e, by }) => ({ id: e.id, format: e.format, mode: e.mode, filename: e.filename, byteSize: e.byteSize, createdBy: by, createdAt: e.createdAt.toISOString(), overrideReason: e.overrideReason }));
}

export async function saveNarrative(user: CurrentUser, projectId: string, narrative: ExportNarrative): Promise<void> {
  const [row] = await (await getDb()).update(t.rfpProjects).set({ narrative, updatedAt: new Date() }).where(eq(t.rfpProjects.id, projectId)).returning({ id: t.rfpProjects.id });
  if (!row) throw notFound("RFP");
  await audit(user.id, "rfp.narrative_saved", "rfp_project", projectId);
}
export const MIME: Record<ExportFormat, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
