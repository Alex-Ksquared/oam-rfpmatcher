import "server-only";
import { asc, eq } from "drizzle-orm";
import type { Brand, ExportDefaults } from "@/lib/types";
import { getDb, t, type Db } from "@/server/db";

export const DEFAULT_BRAND: Brand = { primary: "#1F2A44", accent: "#8C8279", logo: null, bodyFont: "Georgia", headingFont: "Georgia", isPlaceholder: true };
export const DEFAULT_EXPORT: ExportDefaults = {
  contactName: "[EXAMPLE / VERIFY]", contactTitle: "[EXAMPLE / VERIFY]", contactEmail: "[EXAMPLE / VERIFY]", contactPhone: "[EXAMPLE / VERIFY]", address: "Suburban Chicago, Illinois [EXAMPLE / VERIFY]",
  sectionPageBreaks: true, pageMarginInches: 1, appendices: ["disclosures"],
};

export async function getSettings(db?: Db) {
  const [row] = await (db ?? (await getDb())).select().from(t.settings).where(eq(t.settings.id, 1));
  if (!row) throw new Error("Settings row is missing. Restart the app to reseed it.");
  return row;
}
export async function listStrategies(options: { activeOnly?: boolean } = {}) {
  const rows = await (await getDb()).select().from(t.strategies).orderBy(asc(t.strategies.sortOrder), asc(t.strategies.name));
  return options.activeOnly ? rows.filter((s) => s.active) : rows;
}
/** "Custom" strategies carry their free-text label. */
export const strategyLabel = (name: string | null | undefined, custom: string | null | undefined) => custom || name || "Unassigned";
