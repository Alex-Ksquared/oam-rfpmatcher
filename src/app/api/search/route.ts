import { z } from "zod";
import { route } from "@/server/api";
import { searchEverything } from "@/server/search";

export const GET = route({ query: z.object({ q: z.string().max(200) }) }, ({ query }) => searchEverything(query.q));
