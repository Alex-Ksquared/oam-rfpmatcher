import { eq, ne } from "drizzle-orm";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { matchAllowlist, revokeUncoveredSessions } from "@/server/auth/access";
import { getDb, t } from "@/server/db";
import { env } from "@/server/env";
import { AppError, notFound } from "@/server/errors";

export const DELETE = route({ permission: "admin.access" }, async ({ user, params }) => {
  const db = await getDb();
  const [entry] = await db.select().from(t.allowlist).where(eq(t.allowlist.id, params.id!));
  if (!entry) throw notFound("Allowlist entry");
  if (env.allowedDomains.includes(entry.pattern.slice(1)) && entry.pattern.startsWith("@")) throw new AppError("blocked", "This domain is set in ALLOWED_EMAIL_DOMAINS. Change it there.");
  if (!matchAllowlist(user.email, await db.select().from(t.allowlist).where(ne(t.allowlist.id, entry.id)))) throw new AppError("blocked", "Removing this entry would lock you out.");
  await db.delete(t.allowlist).where(eq(t.allowlist.id, entry.id));
  await revokeUncoveredSessions();
  await audit(user.id, "allowlist.removed", "allowlist", entry.id, { pattern: entry.pattern });
});
