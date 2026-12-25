import type { ExportFormat, ExportMode } from "@/lib/types";

const part = (s: string, fallback: string) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, "and").replace(/['’]/g, "").replace(/[^A-Za-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "") || fallback;

/** OAM_RFP_Response_{Prospect}_{Strategy}_{YYYY-MM-DD}_{ClientReady|Internal}.{ext} */
export function exportFilename(o: { prospect: string; strategy: string; date: string; mode: ExportMode; format: ExportFormat; suffix?: string }): string {
  return `OAM_RFP_Response_${part(o.prospect, "Prospect")}_${part(o.strategy, "Strategy")}_${o.date}_${o.mode === "client" ? "ClientReady" : "Internal"}${o.suffix ? `_${part(o.suffix, "")}` : ""}.${o.format}`;
}
/** Calendar date at OAM's headquarters. */
export const todayInChicago = (now = new Date()): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
