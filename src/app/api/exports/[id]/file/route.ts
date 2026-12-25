import { eq } from "drizzle-orm";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { notFound } from "@/server/errors";
import { MIME } from "@/server/export/service";
import { storage } from "@/server/storage";

export const GET = route({}, async ({ user, params }) => {
  const [row] = await (await getDb()).select().from(t.exportsTable).where(eq(t.exportsTable.id, params.id!));
  if (!row) throw notFound("Export");
  const bytes = await storage().get(row.storageKey);
  await audit(user.id, "export.downloaded", "rfp_project", row.projectId, { exportId: row.id });
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": MIME[row.format], "Content-Length": String(bytes.length), "Content-Disposition": `attachment; filename="${row.filename}"`, "Cache-Control": "private, no-store" } });
});
