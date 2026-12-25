import { route } from "@/server/api";
import { destroySession } from "@/server/auth/session";

export const POST = route({}, async () => { await destroySession(); });
