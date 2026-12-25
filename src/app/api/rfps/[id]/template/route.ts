import { z } from "zod";
import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { exportFilename, todayInChicago } from "@/server/export/filename";
import { recordExport } from "@/server/export/job";
import { buildExportModel } from "@/server/export/model";
import { assertExportAllowed, getChecklist } from "@/server/export/service";
import { fillTemplate } from "@/server/export/template";

const Fields = z.object({ mode: z.enum(["client", "internal"]), overrideReason: z.string().trim().max(1_000).optional() });

/** Fills the prospect's own Excel questionnaire. Subject to the same checklist as every other export. */
export const POST = route({ permission: "export.create" }, async ({ user, params, req }) => {
  const form = await req.formData().catch(() => { throw new AppError("bad_request", "Choose an .xlsx file to upload."); });
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("bad_request", "Choose an .xlsx file to upload.");
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw new AppError("unsupported_type", "The questionnaire must be an .xlsx workbook.");
  const { mode, overrideReason } = Fields.parse({ mode: form.get("mode"), overrideReason: form.get("overrideReason") || undefined });
  const { bundle, checklist } = await getChecklist(params.id!, []);
  if (file.size > bundle.settings.maxUploadMb * 1024 * 1024) throw new AppError("too_large", `Files can be up to ${bundle.settings.maxUploadMb} MB.`);
  const { overridden } = assertExportAllowed(checklist, mode, user, overrideReason);
  const date = todayInChicago();
  const { bytes, filled, unmatched } = await fillTemplate(Buffer.from(await file.arrayBuffer()), buildExportModel(bundle, { mode, appendices: [], date }));
  const filename = exportFilename({ prospect: bundle.project.prospect, strategy: bundle.project.strategy, date, mode, format: "xlsx", suffix: "Questionnaire" });
  const exportId = await recordExport({ projectId: params.id!, format: "xlsx", mode, filename, bytes, checklist, userId: user.id, overrideReason: overridden ? overrideReason! : null });
  return { exportId, filename, filled, unmatched };
});
