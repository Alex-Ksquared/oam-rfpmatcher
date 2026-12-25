import { z } from "zod";
import { route } from "@/server/api";
import { commitBatch } from "@/server/bank/staging";

export const POST = route({ permission: "bank.commit", body: z.object({ approve: z.boolean().default(false) }) }, async ({ params, body, user }) => commitBatch(params.batchId!, body, user));
