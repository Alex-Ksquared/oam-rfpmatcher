import { z } from "zod";
import type { Block } from "./types";

const inline = z.object({ text: z.string().max(200_000), bold: z.boolean().optional(), italic: z.boolean().optional(), underline: z.boolean().optional() });
/** Validates structured content sent by the browser. */
export const blockSchema: z.ZodType<Block> = z.discriminatedUnion("type", [
  z.object({ type: z.literal("paragraph"), runs: z.array(inline).max(5_000) }),
  z.object({ type: z.literal("list"), ordered: z.boolean(), items: z.array(z.object({ level: z.number().int().min(0).max(8), runs: z.array(inline).max(2_000) })).max(2_000) }),
  z.object({ type: z.literal("table"), header: z.boolean(), rows: z.array(z.array(z.string().max(50_000)).min(1).max(60)).min(1).max(5_000), caption: z.string().max(1_000).optional() }),
]);
export const blocksSchema = z.array(blockSchema).max(5_000);
