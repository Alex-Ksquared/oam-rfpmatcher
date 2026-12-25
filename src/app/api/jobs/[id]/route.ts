import { eq } from "drizzle-orm";
import type { JobView } from "@/lib/api-client";
import { route } from "@/server/api";
import { getDb, t } from "@/server/db";
import { notFound } from "@/server/errors";

export const GET = route({}, async ({ params }) => {
  const [job] = await (await getDb()).select().from(t.jobs).where(eq(t.jobs.id, params.id!));
  if (!job) throw notFound("Job");
  const { id, type, status, progress, message, error, result } = job;
  return { id, type, status, progress, message, error, result } satisfies JobView;
});
