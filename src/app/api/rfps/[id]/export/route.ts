import { z } from "zod";
import { APPENDICES } from "@/lib/types";
import { route } from "@/server/api";
import { assertExportAllowed, getChecklist } from "@/server/export/service";
import { enqueue } from "@/server/jobs";

const Body = z.object({ format: z.enum(["docx", "pdf", "xlsx"]), mode: z.enum(["client", "internal"]), appendices: z.array(z.enum(APPENDICES)).max(APPENDICES.length).default([]), overrideReason: z.string().trim().max(1_000).optional() });

export const POST = route({ permission: "export.create", body: Body }, async ({ user, params, body }) => {
  const { checklist } = await getChecklist(params.id!, body.appendices);
  assertExportAllowed(checklist, body.mode, user, body.overrideReason);
  return { jobId: await enqueue("export", { projectId: params.id!, ...body }, { userId: user.id }) };
});
