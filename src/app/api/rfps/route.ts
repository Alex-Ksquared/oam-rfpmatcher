import { z } from "zod";
import { route } from "@/server/api";
import { enqueue } from "@/server/jobs";
import { createProject, listProjects } from "@/server/rfps/projects";

export const GET = route({}, async () => ({ projects: await listProjects() }));

const Create = z.object({
  documentId: z.uuid(), title: z.string().max(300).optional(), prospect: z.string().max(200).optional(), rfpId: z.string().max(100).nullish(), strategyId: z.uuid().nullish(),
  customStrategy: z.string().max(100).nullish(), dueDate: z.iso.date().nullish(), submissionContact: z.string().max(300).nullish(),
});
/** Creates the project for an uploaded document and starts extraction. */
export const POST = route({ permission: "rfp.create", body: Create }, async ({ user, body }) => {
  const { id } = await createProject({ ...body, ownerId: user.id });
  const jobId = await enqueue("ingest", { documentId: body.documentId }, { userId: user.id });
  return { id, jobId };
});
