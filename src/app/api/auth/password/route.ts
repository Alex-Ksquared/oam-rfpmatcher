import { and, eq, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { hit } from "@/server/auth/rate-limit";
import { hashToken, SESSION_COOKIE } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";

const Body = z.object({ current: z.string().max(200).default(""), next: z.string().min(12, "Use at least 12 characters.").max(200) });
export const POST = route({ body: Body }, async ({ user, body }) => {
  hit(`password:${user.id}`, 8, 15 * 60_000);
  const db = await getDb();
  const [row] = await db.select({ hash: t.users.passwordHash }).from(t.users).where(eq(t.users.id, user.id));
  if (row?.hash && !(await verifyPassword(body.current, row.hash))) throw new AppError("bad_request", "The current password is not correct.");
  await db.update(t.users).set({ passwordHash: await hashPassword(body.next) }).where(eq(t.users.id, user.id));
  // Other devices have to sign in again with the new password.
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  await db.delete(t.sessions).where(and(eq(t.sessions.userId, user.id), ne(t.sessions.tokenHash, hashToken(token))));
  await audit(user.id, "auth.password_changed", "user", user.id);
});
