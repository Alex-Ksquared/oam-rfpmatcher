import { z } from "zod";
import { route } from "@/server/api";
import { restoreVersion } from "@/server/bank/service";

export const POST = route({ permission: "bank.edit", body: z.object({ version: z.number().int().min(1) }) }, async ({ params, body, user }) => restoreVersion(params.pairId!, body.version, user));
