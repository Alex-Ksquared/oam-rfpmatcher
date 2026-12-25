import { z } from "zod";

const optional = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
export const FactBody = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,79}$/, "Use lowercase letters, numbers and underscores."),
  label: z.string().trim().min(1, "Enter a label.").max(160),
  value: z.string().trim().min(1, "Enter a value.").max(4_000),
  unit: optional(60),
  asOfDate: z.iso.date().nullish().transform((v) => v || null),
  strategyId: z.uuid().nullish().transform((v) => v || null),
  source: optional(240),
  approvedForDisclosure: z.boolean(),
});
