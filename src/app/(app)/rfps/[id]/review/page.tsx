import type { Metadata } from "next";
import { z } from "zod";
import { notFound } from "next/navigation";
import { ExtractionPending } from "@/components/rfps/extraction-pending";
import { ReviewScreen } from "@/components/rfps/review-screen";
import { Page } from "@/components/shell/page";
import { AppError } from "@/server/errors";
import { requireUser } from "@/server/auth/session";
import { loadReview } from "@/server/rfps/review";
import { listStrategies } from "@/server/settings";

export const metadata: Metadata = { title: "Check questions" };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("rfp.edit");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const review = await loadReview(id).catch((error) => { if (error instanceof AppError && error.code === "not_found") notFound(); throw error; });
  const { project, blocks, questions, job } = review;
  if (project.status === "extracting" || project.status === "extraction_failed") {
    return <Page><ExtractionPending projectId={id} title={project.title} jobId={job?.id ?? null} failed={project.status === "extraction_failed" || job?.status === "failed"} error={project.document.parseError ?? job?.error ?? null} /></Page>;
  }
  const strategies = (await listStrategies({ activeOnly: true })).map((s) => ({ id: s.id, name: s.name }));
  return (
    <Page width="full">
      <ReviewScreen
        project={{ id, title: project.title, prospect: project.prospect, rfpId: project.rfpId, dueDate: project.dueDate, submissionContact: project.submissionContact, strategyId: project.strategyId, customStrategy: project.customStrategy, strategyName: project.strategyName, status: project.status, filename: project.document.filename, warnings: project.document.warnings }}
        blocks={blocks} questions={questions} strategies={strategies}
      />
    </Page>
  );
}
