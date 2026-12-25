import { z } from "zod";
import { route } from "@/server/api";
import { enqueue } from "@/server/jobs";
import { getProject } from "@/server/rfps/projects";

/** Drafts every question that has no answer yet. Existing answers are never replaced here. */
export const POST = route({ permission: "rfp.edit", body: z.object({}) }, async ({ user, params }) => {
  const project = await getProject(params.id!);
  return { jobId: await enqueue("draft", { projectId: project.id }, { userId: user.id }) };
});
