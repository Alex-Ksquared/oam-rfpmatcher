import { route } from "@/server/api";
import { getQuestionDetail } from "@/server/rfps/workbench";

export const GET = route({}, async ({ params }) => getQuestionDetail(params.id!, params.qid!));
