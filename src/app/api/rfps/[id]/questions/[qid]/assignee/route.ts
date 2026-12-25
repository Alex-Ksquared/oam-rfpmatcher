import { z } from "zod";
import { route } from "@/server/api";
import { setAssignee } from "@/server/rfps/workbench";

export const PATCH = route({ permission: "rfp.edit", body: z.object({ assigneeId: z.uuid().nullable() }) }, async ({ user, params, body }) => setAssignee(user, params.id!, params.qid!, body.assigneeId));
