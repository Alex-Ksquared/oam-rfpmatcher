import { route } from "@/server/api";
import { BankQuery, listPairs } from "@/server/bank/service";

export const GET = route({ query: BankQuery }, async ({ query }) => listPairs(query));
