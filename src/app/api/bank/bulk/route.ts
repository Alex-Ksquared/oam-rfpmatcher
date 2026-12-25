import { route } from "@/server/api";
import { BulkAction, bulkUpdate } from "@/server/bank/service";

export const POST = route({ permission: "bank.edit", body: BulkAction }, async ({ body, user }) => bulkUpdate(body, user));
