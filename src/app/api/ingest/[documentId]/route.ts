import { route } from "@/server/api";
import { startIngest } from "@/server/ingest/documents";

export const POST = route({ permission: "bank.upload" }, async ({ params, user }) => ({ jobId: await startIngest(params.documentId!, user.id) }));
