import { z } from "zod";
import { route } from "@/server/api";
import { startMatching } from "@/server/rfps/projects";

export const POST = route({ permission: "rfp.edit", body: z.object({ questionIds: z.array(z.uuid()).min(1).max(1000).optional(), draft: z.boolean().optional() }) }, async ({ user, params, body }) => ({
  jobId: await startMatching(params.id!, { ...body, userId: user.id }),
}));
