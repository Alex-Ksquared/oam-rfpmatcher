import { z } from "zod";
import { blocksSchema } from "@/lib/block-schema";
import { route } from "@/server/api";
import { saveAnswer } from "@/server/rfps/answers";
import { requireQuestion } from "@/server/rfps/workbench";

const Body = z.object({ blocks: blocksSchema, expectedVersion: z.number().int().min(0), coalesce: z.boolean().default(false), label: z.string().max(120).optional() });

export const PATCH = route({ permission: "rfp.edit", body: Body }, async ({ user, params, body }) => {
  await requireQuestion(params.id!, params.qid!);
  return saveAnswer({ questionId: params.qid!, origin: "manual", userId: user.id, ...body });
});
