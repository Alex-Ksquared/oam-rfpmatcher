import { route } from "@/server/api";
import { getMatches } from "@/server/matching/service";
import { getQuestion } from "@/server/rfps/projects";

export const GET = route({}, async ({ params }) => {
  const { matchState, noStrongMatch } = await getQuestion(params.id!, params.qid!);
  return { matches: await getMatches(params.qid!), matchState, noStrongMatch };
});
