import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { Role } from "@/lib/types";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";
import type { CurrentUser } from "./session";

export const NOT_ALLOWED = "This email address isn't approved for access. Use your Oberweis Asset Management address, or ask an administrator to add you.";
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

type Entry = { pattern: string; defaultRole: Role };
/** An exact address beats a domain entry, so one person can be given a different starting role. */
export function matchAllowlist(email: string, entries: Entry[]): Entry | null {
  const address = normalizeEmail(email);
  const at = address.lastIndexOf("@");
  if (at < 1 || /[\s,;<>]/.test(address) || address.indexOf("@") !== at) return null;
  const domain = address.slice(at);
  return entries.find((e) => e.pattern === address) ?? entries.find((e) => e.pattern.startsWith("@") && e.pattern === domain) ?? null;
}

export async function assertAllowed(email: string): Promise<Entry> {
  const entries = await (await getDb()).select({ pattern: t.allowlist.pattern, defaultRole: t.allowlist.defaultRole }).from(t.allowlist);
  const entry = matchAllowlist(email, entries);
  if (!entry) throw new AppError("forbidden", NOT_ALLOWED);
  return entry;
}

const nameFromEmail = (email: string) => email.split("@")[0]!.split(/[._-]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ") || email;

/** Finds the person, or creates them with the allowlist entry's starting role on their first sign-in. */
export async function findOrCreateUser(rawEmail: string, profile: { name?: string; ssoSubject?: string } = {}): Promise<CurrentUser> {
  const email = normalizeEmail(rawEmail);
  const entry = await assertAllowed(email);
  const db = await getDb();
  await db.insert(t.users).values({ email, name: profile.name?.trim() || nameFromEmail(email), role: entry.defaultRole, ssoSubject: profile.ssoSubject ?? null }).onConflictDoNothing();
  const [user] = await db.select().from(t.users).where(eq(t.users.email, email));
  if (!user || user.status !== "active") throw new AppError("forbidden", "This account is turned off. Ask an administrator for help.");
  if (profile.ssoSubject) {
    if (user.ssoSubject && user.ssoSubject !== profile.ssoSubject) throw new AppError("forbidden", "This email address is linked to a different single sign-on account. Ask an administrator for help.");
    if (!user.ssoSubject) await db.update(t.users).set({ ssoSubject: profile.ssoSubject }).where(eq(t.users.id, user.id));
  }
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

/** Signs out everyone the current allowlist no longer covers. */
export async function revokeUncoveredSessions(): Promise<void> {
  const db = await getDb();
  const entries = await db.select({ pattern: t.allowlist.pattern, defaultRole: t.allowlist.defaultRole }).from(t.allowlist);
  const users = await db.select({ id: t.users.id, email: t.users.email }).from(t.users);
  const ids = users.filter((u) => !matchAllowlist(u.email, entries)).map((u) => u.id);
  if (ids.length) await db.delete(t.sessions).where(inArray(t.sessions.userId, ids));
}
