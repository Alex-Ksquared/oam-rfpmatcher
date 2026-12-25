import { z } from "zod";

export const dateField = z.iso.date("Enter a valid date");
const runs = z.array(z.object({ text: z.string().max(50_000), bold: z.boolean().optional(), italic: z.boolean().optional(), underline: z.boolean().optional() })).max(2000);
export const BlocksSchema = z.array(z.discriminatedUnion("type", [
  z.object({ type: z.literal("paragraph"), runs }),
  z.object({ type: z.literal("list"), ordered: z.boolean(), items: z.array(z.object({ level: z.number().int().min(0).max(8), runs })).max(2000) }),
  z.object({ type: z.literal("table"), header: z.boolean(), rows: z.array(z.array(z.string().max(20_000)).max(60)).max(2000), caption: z.string().max(500).optional() }),
])).max(5000);
