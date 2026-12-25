import { z } from "zod";
import { route } from "@/server/api";
import { addQuestion, getProject, listQuestions } from "@/server/rfps/projects";

export const GET = route({}, async ({ params }) => {
  await getProject(params.id!);
  return { questions: await listQuestions(params.id!) };
});

const Add = z.object({ afterId: z.uuid().nullable(), sectionPath: z.array(z.string().max(300)).max(8), questionNumber: z.string().trim().max(40), questionText: z.string().trim().min(1, "Enter the question text").max(20_000) });
export const POST = route({ permission: "rfp.edit", body: Add }, async ({ params, body: { afterId, ...values } }) => ({ question: await addQuestion(params.id!, afterId, values) }));
