import { z } from "zod";
import { route } from "@/server/api";
import { mergePairs } from "@/server/bank/duplicates";

const Body = z.object({ canonicalId: z.uuid(), otherIds: z.array(z.uuid()).min(1).max(50), keepAsVersions: z.boolean().default(true) });
export const POST = route({ permission: "bank.merge", body: Body }, async ({ body, user }) => mergePairs(body, user));
