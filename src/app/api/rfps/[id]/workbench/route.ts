import { route } from "@/server/api";
import { getWorkbench } from "@/server/rfps/workbench";

export const GET = route({}, async ({ params }) => getWorkbench(params.id!));
