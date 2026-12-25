import { eq } from "drizzle-orm";
import { z } from "zod";
import { APPENDICES } from "@/lib/types";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { getSettings } from "@/server/settings";

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a six-digit hex color such as #1F2A44.");
const line = z.string().trim().max(200);
const FONTS = ["Georgia", "Cambria", "Times New Roman", "Calibri", "Arial", "Garamond"] as const;
const Body = z.object({
  stalenessDays: z.number().int().min(1).max(1_095),
  maxUploadMb: z.number().int().min(1).max(200),
  brand: z.object({
    primary: hex, accent: hex, bodyFont: z.enum(FONTS), headingFont: z.enum(FONTS), isPlaceholder: z.boolean(),
    logo: z.string().max(1_400_000, "Use a logo under 1 MB.").regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/, "Use a PNG or JPEG logo.").nullable(),
  }),
  exportDefaults: z.object({ contactName: line, contactTitle: line, contactEmail: line, contactPhone: line, address: z.string().trim().max(400), sectionPageBreaks: z.boolean(), pageMarginInches: z.union([z.literal(1), z.literal(0.8)]), appendices: z.array(z.enum(APPENDICES)) }),
}).partial();

export const GET = route({}, async () => getSettings());
export const PATCH = route({ permission: "settings.edit", body: Body }, async ({ user, body }) => {
  await (await getDb()).update(t.settings).set({ ...body, updatedAt: new Date() }).where(eq(t.settings.id, 1));
  await audit(user.id, "settings.updated", "settings", "1", { fields: Object.keys(body) });
});
