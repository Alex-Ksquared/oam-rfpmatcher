import "server-only";
import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { getDb, t } from "@/server/db";
import type { JobContext } from "@/server/jobs";
import type { JobPayloads } from "@/server/jobs/registry";
import { documentText, embeddingProvider } from "./embeddings";

/** Embeds pairs that have no vector from the current provider. Editing a pair should clear `embedding`, or pass its id here. */
export async function run(payload: JobPayloads["embed"], ctx: Pick<JobContext, "progress">): Promise<Record<string, unknown>> {
  const db = await getDb();
  const provider = embeddingProvider();
  const missing = or(isNull(t.qaPairs.embedding), isNull(t.qaPairs.embeddingModel), ne(t.qaPairs.embeddingModel, provider.id));
  const scope = payload.pairIds?.length ? inArray(t.qaPairs.id, payload.pairIds) : and(missing, ne(t.qaPairs.complianceStatus, "Archived"));
  const rows = await db.select({ id: t.qaPairs.id, sectionPath: t.qaPairs.sectionPath, questionText: t.qaPairs.questionText, answerMarkdown: t.qaPairs.answerMarkdown }).from(t.qaPairs).where(scope);
  for (let i = 0; i < rows.length; i += 64) {
    const batch = rows.slice(i, i + 64);
    const vectors = await provider.embed(batch.map(documentText), "document");
    await db.transaction(async (tx) => {
      for (const [j, row] of batch.entries()) await tx.update(t.qaPairs).set({ embedding: vectors[j], embeddingModel: provider.id }).where(eq(t.qaPairs.id, row.id));
    });
    await ctx.progress((i + batch.length) / rows.length, `Indexed ${i + batch.length} of ${rows.length} pairs`);
  }
  return { embedded: rows.length };
}
