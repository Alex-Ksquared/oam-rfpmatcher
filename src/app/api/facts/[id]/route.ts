import { route } from "@/server/api";
import { updateFact } from "@/server/facts";
import { FactBody } from "@/server/facts/schema";

export const PATCH = route({ permission: "facts.edit", body: FactBody }, ({ user, params, body }) => updateFact(user, params.id!, body));
