import { route } from "@/server/api";
import { findDuplicates } from "@/server/bank/duplicates";

export const GET = route({}, async () => ({ groups: await findDuplicates() }));
