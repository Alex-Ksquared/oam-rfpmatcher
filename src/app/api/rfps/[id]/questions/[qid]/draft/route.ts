import { z } from "zod";
import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { enqueue } from "@/server/jobs";
import { getMatches } from "@/server/matching/service";
import { getQuestion } from "@/server/rfps/projects";

const Control = z.discriminatedUnion("type", [
  z.object({ type: z.literal("generate") }), z.object({ type: z.literal("tighten"), words: z.number().int().min(10).max(10_000) }), z.object({ type: z.literal("tailor"), strategy: z.string().trim().min(1).max(100) }),
  z.object({ type: z.literal("concise") }), z.object({ type: z.literal("detailed") }), z.object({ type: z.literal("adopt"), rank: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  z.object({ type: z.literal("instruction"), text: z.string().trim().min(1, "Enter an instruction").max(2_000) }),
]);
export const POST = route({ permission: "rfp.edit", body: z.object({ control: Control }) }, async ({ user, params, body }) => {
  const question = await getQuestion(params.id!, params.qid!);
  const { control } = body;
  if (control.type === "adopt" && !(await getMatches(question.id)).some((m) => m.rank === control.rank)) throw new AppError("bad_request", `This question has no Match #${control.rank}.`);
  return { jobId: await enqueue("draft", { projectId: question.projectId, questionIds: [question.id], control }, { userId: user.id }) };
});
