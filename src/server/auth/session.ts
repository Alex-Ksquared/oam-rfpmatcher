import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { can, type Permission } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import { getDb, t } from "@/server/db";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";

export const SESSION_COOKIE = "oam_session";
const SESSION_HOURS = 12;

export type CurrentUser = { id: string; email: string; name: string; role: Role };
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: t.users.id, email: t.users.email, name: t.users.name, role: t.users.role })
    .from(t.sessions)
    .innerJoin(t.users, eq(t.users.id, t.sessions.userId))
    .where(and(eq(t.sessions.tokenHash, hashToken(token)), gt(t.sessions.expiresAt, new Date()), eq(t.users.status, "active")));
  return row ?? null;
});

/** For pages: sends signed-out visitors to the login screen. */
export async function requireUser(permission?: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (permission && !can(user.role, permission)) redirect("/?denied=1");
  return user;
}

export function assertCan(user: CurrentUser, permission: Permission): void {
  if (!can(user.role, permission)) throw new AppError("forbidden", "Your role doesn't allow this action.");
}

export async function createSession(userId: string): Promise<void> {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
  await db.insert(t.sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
  await db.update(t.users).set({ lastLoginAt: new Date() }).where(eq(t.users.id, userId));
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https://"), path: "/", expires: expiresAt });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await (await getDb()).delete(t.sessions).where(eq(t.sessions.tokenHash, hashToken(token)));
  jar.delete(SESSION_COOKIE);
}
