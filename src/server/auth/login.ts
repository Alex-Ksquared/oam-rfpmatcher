import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { assertAllowed, findOrCreateUser, normalizeEmail } from "./access";
import { verifyPassword } from "./password";
import { hashToken, type CurrentUser } from "./session";

const LINK_MINUTES = 15;

export async function checkPassword(rawEmail: string, password: string): Promise<CurrentUser> {
  const email = normalizeEmail(rawEmail);
  await assertAllowed(email);
  const [user] = await (await getDb()).select().from(t.users).where(eq(t.users.email, email));
  const ok = await verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !ok || user.status !== "active") throw new AppError("unauthorized", "That email and password don't match. Check them, or use a sign-in link instead.");
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

export const canSendLinks = () => !!env.smtpUrl || env.demoMode;

/** Creates a one-time link and emails it. In demo mode without SMTP, the link is returned so the page can show it. */
export async function sendLoginLink(rawEmail: string): Promise<{ demoLink: string | null }> {
  const email = normalizeEmail(rawEmail);
  await assertAllowed(email);
  if (!canSendLinks()) throw new AppError("blocked", "Sign-in links need an email server. Ask an administrator to set SMTP_URL.");
  const db = await getDb();
  await db.delete(t.loginTokens).where(lt(t.loginTokens.expiresAt, new Date()));
  const token = randomBytes(32).toString("base64url");
  await db.insert(t.loginTokens).values({ tokenHash: hashToken(token), email, expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000) });
  const link = `${env.appUrl}/login/link?token=${token}`;
  if (!env.smtpUrl) return { demoLink: `/login/link?token=${token}` };
  const { createTransport } = await import("nodemailer");
  await createTransport(env.smtpUrl).sendMail({
    from: env.mailFrom,
    to: email,
    subject: "Your OAM RFP Matcher sign-in link",
    text: `Open this link to sign in to OAM RFP Matcher:\n\n${link}\n\nIt works once and expires in ${LINK_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
  });
  return { demoLink: null };
}

export async function redeemLoginLink(token: string): Promise<CurrentUser> {
  const [row] = await (await getDb())
    .update(t.loginTokens).set({ usedAt: new Date() })
    .where(and(eq(t.loginTokens.tokenHash, hashToken(token)), isNull(t.loginTokens.usedAt), gt(t.loginTokens.expiresAt, new Date())))
    .returning({ email: t.loginTokens.email });
  if (!row) throw new AppError("unauthorized", "This sign-in link has expired or was already used. Ask for a new one.");
  return findOrCreateUser(row.email);
}

export const recordLogin = (user: CurrentUser, method: "password" | "link" | "sso" | "demo") => audit(user.id, "auth.login", "user", user.id, { method });
