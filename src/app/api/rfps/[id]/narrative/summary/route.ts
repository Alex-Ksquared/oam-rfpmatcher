import { route } from "@/server/api";
import { draftExecutiveSummary } from "@/server/drafting/summary";

/** Returns a draft for the editor. Nothing is saved until the person saves it. */
export const POST = route({ permission: "rfp.edit" }, async ({ params }) => ({ blocks: await draftExecutiveSummary(params.id!) }));
