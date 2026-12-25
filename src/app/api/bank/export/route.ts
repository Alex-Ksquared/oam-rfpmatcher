import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { exportBank } from "@/server/bank/export";

export const GET = route({}, async ({ user }) => {
  const bytes = await exportBank();
  await audit(user.id, "bank.exported", "qa_pair", null);
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="OAM_QA_Bank_${new Date().toISOString().slice(0, 10)}.xlsx"`, "Cache-Control": "private, no-store" } });
});
