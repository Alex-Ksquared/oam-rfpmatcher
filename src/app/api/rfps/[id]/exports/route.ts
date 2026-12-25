import { route } from "@/server/api";
import { listExports } from "@/server/export/service";

export const GET = route({}, async ({ params }) => ({ exports: await listExports(params.id!) }));
