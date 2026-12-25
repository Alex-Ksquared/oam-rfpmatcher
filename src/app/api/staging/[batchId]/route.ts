import { route } from "@/server/api";
import { getBatch, patchStaging, StagingPatch } from "@/server/bank/staging";

export const GET = route({}, async ({ params }) => getBatch(params.batchId!));
export const PATCH = route({ permission: "bank.commit", body: StagingPatch }, async ({ params, body, user }) => { await patchStaging(params.batchId!, body, user); });
