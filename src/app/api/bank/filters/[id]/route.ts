import { and, eq } from "drizzle-orm";
import { route } from "@/server/api";
import { getDb, t } from "@/server/db";

export const DELETE = route({}, async ({ user, params }) => { await (await getDb()).delete(t.savedFilters).where(and(eq(t.savedFilters.id, params.id!), eq(t.savedFilters.userId, user.id))); });
