import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ExportView } from "@/components/export/export-view";
import { Page } from "@/components/shell/page";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { loadBundle } from "@/server/export/load";
import { listExports } from "@/server/export/service";
import { buildChecklist } from "@/server/rfps/checklist";

export const metadata: Metadata = { title: "Export" };

export default async function ExportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const bundle = await loadBundle(id).catch((error) => { if (error instanceof AppError && error.code === "not_found") notFound(); throw error; });
  const appendices = bundle.settings.exportDefaults.appendices;
  return (
    <Page>
      <ExportView
        project={{ id, title: bundle.project.title, prospect: bundle.project.prospect, strategy: bundle.project.strategy }}
        sections={Object.fromEntries(bundle.questions.map((q) => [q.id, q.sectionPath[0] ?? ""]))}
        initialNarrative={bundle.narrative} initialChecklist={buildChecklist(bundle, { appendices })} initialExports={await listExports(id)} defaultAppendices={appendices}
        can={{ edit: can(user.role, "rfp.edit"), create: can(user.role, "export.create"), override: can(user.role, "export.override") }}
      />
    </Page>
  );
}
