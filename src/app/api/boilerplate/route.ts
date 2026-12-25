import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { blocksToMarkdown, markdownToBlocks } from "@/lib/blocks";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { notFound } from "@/server/errors";

export const GET = route({}, async () => ({
  items: (await (await getDb()).select().from(t.boilerplate).orderBy(asc(t.boilerplate.label))).map((b) => ({ key: b.key, label: b.label, markdown: blocksToMarkdown(b.blocks), updatedAt: b.updatedAt })),
}));
export const PATCH = route({ permission: "boilerplate.edit", body: z.object({ key: z.string().max(80), markdown: z.string().trim().min(1, "Enter some text.").max(60_000) }) }, async ({ user, body }) => {
  const [row] = await (await getDb()).update(t.boilerplate).set({ blocks: markdownToBlocks(body.markdown), updatedBy: user.id, updatedAt: new Date() }).where(eq(t.boilerplate.key, body.key)).returning({ key: t.boilerplate.key });
  if (!row) throw notFound("Boilerplate");
  await audit(user.id, "boilerplate.updated", "boilerplate", body.key);
});
