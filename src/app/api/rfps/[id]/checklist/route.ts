import { z } from "zod";
import { APPENDICES, type AppendixKey } from "@/lib/types";
import { route } from "@/server/api";
import { getChecklist } from "@/server/export/service";

const Query = z.object({ appendices: z.string().optional() });

export const GET = route({ query: Query }, async ({ params, query }) => {
  const appendices = (query.appendices ?? "").split(",").filter((a): a is AppendixKey => (APPENDICES as readonly string[]).includes(a));
  return (await getChecklist(params.id!, appendices)).checklist;
});
