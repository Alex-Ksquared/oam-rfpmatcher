import { eq } from "drizzle-orm";
import { z } from "zod";
import { ROLES } from "@/lib/types";
import { recordLogin } from "@/server/auth/login";
import { publicRoute } from "@/server/auth/public-route";
import { createSession } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { env } from "@/server/env";
import { notFound } from "@/server/errors";
import { DEMO_USERS } from "@/server/seed/base";

export const POST = publicRoute(z.object({ role: z.enum(ROLES) }), async ({ role }) => {
  const demo = env.demoMode ? DEMO_USERS.find((u) => u.role === role) : undefined;
  if (!demo) throw notFound("Demo sign-in");
  const [user] = await (await getDb()).select().from(t.users).where(eq(t.users.email, demo.email));
  if (!user || user.status !== "active") throw notFound("Demo user");
  await createSession(user.id);
  await recordLogin(user, "demo");
});
