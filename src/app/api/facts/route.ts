import { route } from "@/server/api";
import { createFact, listFacts } from "@/server/facts";
import { FactBody } from "@/server/facts/schema";

export const GET = route({}, async () => ({ facts: await listFacts() }));
export const POST = route({ permission: "facts.edit", body: FactBody }, async ({ user, body }) => ({ id: await createFact(user, body) }));
