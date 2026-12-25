import { route } from "@/server/api";
import { listVersions } from "@/server/bank/service";

export const GET = route({}, async ({ params }) => ({ versions: await listVersions(params.pairId!) }));
