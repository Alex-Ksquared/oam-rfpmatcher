import { z } from "zod";
import { route } from "@/server/api";
import { enqueue } from "@/server/jobs";
import { AppError } from "@/server/errors";
import { getProject, listQuestions, updateProject } from "@/server/rfps/projects";

export const GET = route({}, async ({ params }) => ({ project: await getProject(params.id!), questions: await listQuestions(params.id!) }));

const Patch = z.object({
  title: z.string().trim().min(1).max(300), prospect: z.string().trim().max(200), rfpId: z.string().trim().max(100).nullable(), strategyId: z.uuid().nullable(), customStrategy: z.string().trim().max(100).nullable(),
  dueDate: z.iso.date().nullable(), submissionContact: z.string().trim().max(300).nullable(), ownerId: z.uuid().nullable(), status: z.enum(["active", "submitted", "archived"]),
}).partial();
export const PATCH = route({ permission: "rfp.edit", body: Patch }, async ({ user, params, body }) => ({ project: await updateProject(params.id!, body, user.id) }));

/** Runs extraction again. Corrections made during review are replaced. */
export const POST = route({ permission: "rfp.edit", body: z.object({ action: z.literal("extract") }) }, async ({ user, params }) => {
  const project = await getProject(params.id!);
  if (!["extracting", "extraction_failed", "review"].includes(project.status)) throw new AppError("conflict", "This RFP is already past extraction review.");
  return { jobId: await enqueue("ingest", { documentId: project.sourceDocumentId }, { userId: user.id }) };
});
