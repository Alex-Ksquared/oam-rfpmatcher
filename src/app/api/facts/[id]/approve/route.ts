import { route } from "@/server/api";
import { approveFact } from "@/server/facts";

export const POST = route({ permission: "facts.edit" }, ({ user, params }) => approveFact(user, params.id!));
