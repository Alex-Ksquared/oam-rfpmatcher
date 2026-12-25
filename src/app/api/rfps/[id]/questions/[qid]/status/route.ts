import { z } from "zod";
import { route } from "@/server/api";
import { setStatus } from "@/server/rfps/workbench";

const Body = z.object({ status: z.enum(["Drafted", "Needs SME", "Approved"]), answerVersion: z.number().int().min(0) });

export const POST = route({ permission: "rfp.edit", body: Body }, async ({ user, params, body }) => setStatus(user, params.id!, params.qid!, body.status, body.answerVersion));
