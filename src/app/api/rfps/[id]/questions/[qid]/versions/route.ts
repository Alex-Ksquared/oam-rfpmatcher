import { z } from "zod";
import { route } from "@/server/api";
import { getVersion, restoreVersion } from "@/server/rfps/workbench";

export const GET = route({ query: z.object({ version: z.coerce.number().int().positive() }) }, async ({ params, query }) => getVersion(params.id!, params.qid!, query.version));
export const POST = route({ permission: "rfp.edit", body: z.object({ version: z.number().int().positive(), expectedVersion: z.number().int().min(0) }) }, async ({ user, params, body }) =>
  restoreVersion(user, params.id!, params.qid!, body.version, body.expectedVersion));
