import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { Page } from "@/components/shell/page";
import { Workbench } from "@/components/workbench/workbench";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { getWorkbench } from "@/server/rfps/workbench";

export const metadata: Metadata = { title: "Review workbench" };

export default async function WorkbenchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { q } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await getWorkbench(id).catch((error) => { if (error instanceof AppError && error.code === "not_found") notFound(); throw error; });
  if (["extracting", "extraction_failed", "review"].includes(data.project.status)) redirect(`/rfps/${id}/review`);
  return (
    <Page width="full">
      <Workbench initial={data} initialQuestionId={data.questions.some((x) => x.id === q) ? q! : null} can={{ edit: can(user.role, "rfp.edit"), approve: can(user.role, "answer.approve") }} />
    </Page>
  );
}
