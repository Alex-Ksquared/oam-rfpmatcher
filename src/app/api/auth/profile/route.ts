import { eq } from "drizzle-orm";
import { z } from "zod";
import { route } from "@/server/api";
import { getDb, t } from "@/server/db";

export const PATCH = route({ body: z.object({ name: z.string().trim().min(1, "Enter your name.").max(120) }) }, async ({ user, body }) => {
  await (await getDb()).update(t.users).set({ name: body.name }).where(eq(t.users.id, user.id));
});
