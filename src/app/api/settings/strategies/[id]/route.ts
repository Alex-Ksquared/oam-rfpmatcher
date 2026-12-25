import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";

const Body = z.object({ name: z.string().trim().min(1, "Enter a strategy name.").max(120), benchmarkLabel: z.string().trim().max(160).nullable(), active: z.boolean() }).partial();
export const PATCH = route({ permission: "settings.edit", body: Body }, async ({ user, params, body }) => {
  const db = await getDb();
  const [row] = await db.select().from(t.strategies).where(eq(t.strategies.id, params.id!));
  if (!row) throw notFound("Strategy");
  // Matching and export rules look these two up, so they keep their names and stay on.
  if ((row.isFirmWide || row.name === "Custom") && (body.active === false || (body.name && body.name !== row.name))) throw new AppError("blocked", `${row.name} is built in and can't be renamed or turned off.`);
  if (body.name && (await db.select({ id: t.strategies.id }).from(t.strategies).where(and(eq(t.strategies.name, body.name), ne(t.strategies.id, row.id)))).length) throw new AppError("conflict", "A strategy with this name already exists.");
  if (Object.keys(body).length) await db.update(t.strategies).set(body).where(eq(t.strategies.id, row.id));
  await audit(user.id, "strategy.updated", "strategy", row.id, { fields: Object.keys(body) });
});
