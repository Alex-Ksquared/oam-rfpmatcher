import { z } from "zod";
import { ROLES } from "@/lib/types";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { AppError } from "@/server/errors";

const Body = z.object({
  pattern: z.string().trim().toLowerCase().regex(/^[^\s@]*@[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Enter a full email address, or a domain such as @oberweis.net."),
  note: z.string().trim().max(200).nullish(), defaultRole: z.enum(ROLES),
});
export const POST = route({ permission: "admin.access", body: Body }, async ({ user, body }) => {
  const [row] = await (await getDb()).insert(t.allowlist).values({ ...body, note: body.note || null }).onConflictDoNothing().returning({ id: t.allowlist.id });
  if (!row) throw new AppError("conflict", "This entry is already on the allowlist.");
  await audit(user.id, "allowlist.added", "allowlist", row.id, { pattern: body.pattern, defaultRole: body.defaultRole });
  return row;
});
