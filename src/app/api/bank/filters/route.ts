import { z } from "zod";
import { route } from "@/server/api";
import { listSavedFilters } from "@/server/bank/service";
import { getDb, t } from "@/server/db";

export const GET = route({}, async ({ user }) => ({ filters: await listSavedFilters(user.id) }));
export const POST = route({ body: z.object({ name: z.string().trim().min(1, "Name this filter").max(80), query: z.string().max(2000) }) }, async ({ user, body }) => {
  const [row] = await (await getDb()).insert(t.savedFilters).values({ ...body, userId: user.id }).returning({ id: t.savedFilters.id });
  return row;
});
