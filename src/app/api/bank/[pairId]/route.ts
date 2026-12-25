import { route } from "@/server/api";
import { getPair, PairPatch, updatePair } from "@/server/bank/service";

export const GET = route({}, async ({ params }) => getPair(params.pairId!));
export const PATCH = route({ permission: "bank.edit", body: PairPatch }, async ({ params, body, user }) => updatePair(params.pairId!, body, user));
