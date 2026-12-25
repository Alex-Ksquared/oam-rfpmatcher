import { z } from "zod";
import { CATEGORIES } from "@/lib/types";
import { route } from "@/server/api";
import { deleteQuestion, getQuestion, mergeWithNext, splitQuestion, updateQuestion } from "@/server/rfps/projects";

export const GET = route({}, async ({ params }) => ({ question: await getQuestion(params.id!, params.qid!) }));

const limit = z.number().int().positive().max(1_000_000).optional();
const Patch = z.object({
  sectionPath: z.array(z.string().trim().min(1).max(300)).max(8), questionNumber: z.string().trim().max(40), questionText: z.string().trim().min(1, "Enter the question text").max(20_000),
  subQuestions: z.array(z.object({ label: z.string().trim().max(20), text: z.string().trim().min(1).max(5_000) })).max(50), instructions: z.string().trim().max(5_000).nullable(),
  limits: z.object({ words: limit, chars: limit, sentences: limit }), responseType: z.enum(["narrative", "yes_no", "table", "attachment"]), category: z.enum(CATEGORIES), reviewed: z.boolean(),
}).partial();
export const PATCH = route({ permission: "rfp.edit", body: Patch }, async ({ user, params, body }) => ({ question: await updateQuestion(params.id!, params.qid!, body, user.id) }));

const Action = z.discriminatedUnion("action", [z.object({ action: z.literal("split"), at: z.number().int().positive() }), z.object({ action: z.literal("merge_next") })]);
export const POST = route({ permission: "rfp.edit", body: Action }, async ({ params, body }) => {
  if (body.action === "split") await splitQuestion(params.id!, params.qid!, body.at);
  else await mergeWithNext(params.id!, params.qid!);
});

export const DELETE = route({ permission: "rfp.edit" }, async ({ user, params }) => { await deleteQuestion(params.id!, params.qid!, user.id); });
