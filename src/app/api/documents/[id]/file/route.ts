import { route } from "@/server/api";
import { getDocument } from "@/server/ingest/documents";
import { storage } from "@/server/storage";

export const GET = route({}, async ({ params }) => {
  const document = await getDocument(params.id!);
  const bytes = await storage().get(document.storageKey);
  const ascii = document.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": document.mime, "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(document.filename)}`, "Cache-Control": "private, no-store" } });
});
