import "server-only";
import { getDb, t } from "@/server/db";

/** Records who did what. Keep `detail` to ids, statuses and counts, never document content. */
export async function audit(userId: string | null, action: string, entityType: string, entityId: string | null, detail: Record<string, unknown> = {}): Promise<void> {
  await (await getDb()).insert(t.auditLog).values({ userId, action, entityType, entityId, detail });
}
