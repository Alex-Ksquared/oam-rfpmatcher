import { eq } from "drizzle-orm";
import { z } from "zod";
import { ROLES } from "@/lib/types";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";

export const PATCH = route({ permission: "admin.access", body: z.object({ role: z.enum(ROLES), status: z.enum(["active", "disabled"]) }).partial() }, async ({ user, params, body }) => {
  if (params.id === user.id) throw new AppError("blocked", "Ask another administrator to change your own access.");
  const db = await getDb();
  if (!Object.keys(body).length) return;
  const [row] = await db.update(t.users).set(body).where(eq(t.users.id, params.id!)).returning({ id: t.users.id });
  if (!row) throw notFound("User");
  if (body.status === "disabled") await db.delete(t.sessions).where(eq(t.sessions.userId, row.id));
  await audit(user.id, "user.updated", "user", row.id, body);
});
