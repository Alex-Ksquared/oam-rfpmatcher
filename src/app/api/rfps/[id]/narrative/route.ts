import { z } from "zod";
import { blocksSchema } from "@/lib/block-schema";
import { route } from "@/server/api";
import { loadBundle } from "@/server/export/load";
import { saveNarrative } from "@/server/export/service";

const line = z.string().trim().max(300);
const Narrative = z.object({
  letter: z.object({ addressee: z.string().trim().max(1_000), salutation: line, body: blocksSchema, signerName: line, signerTitle: line }),
  executiveSummary: blocksSchema,
  certification: z.object({ statement: blocksSchema, name: line, title: line }),
});

export const GET = route({}, async ({ params }) => (await loadBundle(params.id!)).narrative);
export const PATCH = route({ permission: "rfp.edit", body: Narrative }, async ({ user, params, body }) => saveNarrative(user, params.id!, body));
