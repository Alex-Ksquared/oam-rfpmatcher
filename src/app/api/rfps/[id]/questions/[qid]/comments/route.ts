import { z } from "zod";
import { route } from "@/server/api";
import { addComment, listComments, resolveComment } from "@/server/rfps/comments";
import { requireQuestion } from "@/server/rfps/workbench";

export const GET = route({}, async ({ params }) => {
  await requireQuestion(params.id!, params.qid!);
  return { comments: await listComments(params.qid!) };
});
export const POST = route({ permission: "rfp.edit", body: z.object({ body: z.string().trim().min(1).max(5_000) }) }, async ({ user, params, body }) => {
  await requireQuestion(params.id!, params.qid!);
  await addComment(params.qid!, user.id, body.body);
  return { comments: await listComments(params.qid!) };
});
export const PATCH = route({ permission: "rfp.edit", body: z.object({ commentId: z.uuid(), resolved: z.boolean() }) }, async ({ params, body }) => {
  await requireQuestion(params.id!, params.qid!);
  await resolveComment(params.qid!, body.commentId, body.resolved);
  return { comments: await listComments(params.qid!) };
});
