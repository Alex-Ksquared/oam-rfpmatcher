import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { getDb, sql, t } from "@/server/db";
import { AppError } from "@/server/errors";

const Body = z.object({ name: z.string().trim().min(1, "Enter a strategy name.").max(120), benchmarkLabel: z.string().trim().max(160).nullish() });
export const POST = route({ permission: "settings.edit", body: Body }, async ({ user, body }) => {
  const [row] = await (await getDb()).insert(t.strategies).values({ name: body.name, benchmarkLabel: body.benchmarkLabel || null, sortOrder: sql`(select coalesce(max(sort_order), 0) + 1 from strategies)` }).onConflictDoNothing().returning({ id: t.strategies.id });
  if (!row) throw new AppError("conflict", "A strategy with this name already exists.");
  await audit(user.id, "strategy.created", "strategy", row.id);
  return row;
});
