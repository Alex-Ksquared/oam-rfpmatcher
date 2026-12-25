import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Checklist, ExportFormat, ExportMode } from "@/lib/types";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";
import { PermanentJobError, type JobContext } from "@/server/jobs";
import type { JobPayloads } from "@/server/jobs/registry";
import { storage } from "@/server/storage";
import { exportFilename, todayInChicago } from "./filename";
import { buildExportModel } from "./model";
import { assertExportAllowed, getChecklist, MIME } from "./service";

export async function run(payload: JobPayloads["export"], ctx: JobContext): Promise<{ exportId: string; filename: string }> {
  const { projectId, format, mode, appendices, overrideReason } = payload;
  await ctx.progress(0.1, "Checking the response");
  const { bundle, checklist } = await getChecklist(projectId, appendices);
  const db = await getDb();
  const [user] = ctx.userId ? await db.select({ role: t.users.role }).from(t.users).where(eq(t.users.id, ctx.userId)) : [];
  let overridden: boolean;
  try {
    ({ overridden } = assertExportAllowed(checklist, mode, user ?? null, overrideReason));
  } catch (error) {
    throw error instanceof AppError ? new PermanentJobError(error.message) : error;
  }
  const date = todayInChicago();
  const model = buildExportModel(bundle, { mode, appendices, date });
  await ctx.progress(0.3, `Building the ${LABEL[format]}`);
  const bytes = await render(format, model);
  await ctx.progress(0.9, "Saving the file");
  const filename = exportFilename({ prospect: bundle.project.prospect, strategy: bundle.project.strategy, date, mode, format });
  return { exportId: await recordExport({ projectId, format, mode, filename, bytes, checklist, userId: ctx.userId, overrideReason: overridden ? overrideReason!.trim() : null }), filename };
}
const LABEL: Record<ExportFormat, string> = { docx: "Word document", pdf: "PDF", xlsx: "Excel workbook" };

async function render(format: ExportFormat, model: ReturnType<typeof buildExportModel>): Promise<Buffer> {
  if (format === "docx") return (await import("./docx")).renderDocx(model);
  if (format === "pdf") return (await import("./pdf")).renderPdf(model);
  return (await import("./xlsx")).renderXlsx(model);
}

export async function recordExport(o: { projectId: string; format: ExportFormat; mode: ExportMode; filename: string; bytes: Buffer; checklist: Checklist; userId: string | null; overrideReason: string | null }): Promise<string> {
  const storageKey = `exports/${o.projectId}/${randomUUID()}.${o.format}`;
  await storage().put(storageKey, o.bytes, MIME[o.format]);
  const [row] = await (await getDb()).insert(t.exportsTable).values({
    projectId: o.projectId, format: o.format, mode: o.mode, filename: o.filename, storageKey, byteSize: o.bytes.length, checklistSnapshot: o.checklist, createdBy: o.userId,
    overrideBy: o.overrideReason ? o.userId : null, overrideReason: o.overrideReason,
  }).returning({ id: t.exportsTable.id });
  await audit(o.userId, "export.created", "rfp_project", o.projectId, { exportId: row!.id, format: o.format, mode: o.mode, blocking: o.checklist.blockingCount, warnings: o.checklist.warningCount });
  if (o.overrideReason) await audit(o.userId, "export.checklist_overridden", "rfp_project", o.projectId, { exportId: row!.id, reason: o.overrideReason, blocking: o.checklist.blockingCount });
  return row!.id;
}
