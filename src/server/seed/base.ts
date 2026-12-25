import "server-only";
import { eq } from "drizzle-orm";
import { p } from "@/lib/blocks";
import type { Block, Role } from "@/lib/types";
import { PLACEHOLDER } from "@/lib/verify";
import { hashPassword } from "@/server/auth/password";
import { t, type Db } from "@/server/db";
import { env } from "@/server/env";
import { DEFAULT_BRAND, DEFAULT_EXPORT } from "@/server/settings";

export const DEMO_PASSWORD = "demo-access";
export const DEMO_USERS: { email: string; name: string; role: Role }[] = [
  { email: "contributor.demo@oberweis.net", name: "Casey Contributor (demo)", role: "contributor" },
  { email: "reviewer.demo@oberweis.net", name: "Riley Reviewer (demo)", role: "reviewer" },
  { email: "compliance.demo@oberweis.net", name: "Quinn Compliance (demo)", role: "compliance" },
  { email: "admin.demo@oberweis.net", name: "Avery Admin (demo)", role: "admin" },
];

const STRATEGIES = ["Firm-Wide", "Micro-Cap", "Small-Cap Opportunities", "International Opportunities", "Global Opportunities", "Custom"];

const V = PLACEHOLDER;
const FACTS: { key: string; label: string; value: string; unit?: string; source?: string; strategy?: string; disclosure?: boolean }[] = [
  { key: "firm_legal_name", label: "Firm legal name", value: `Oberweis Asset Management, Inc. ${V}`, source: "Form ADV Part 1, Item 1.A" },
  { key: "headquarters", label: "Headquarters", value: `Suburban Chicago, Illinois ${V}`, source: "Form ADV Part 1, Item 1.F" },
  { key: "offices", label: "Other offices", value: `Hong Kong; United Kingdom ${V}`, source: "Form ADV Part 1, Schedule D" },
  { key: "firm_aum", label: "Firm assets under management", value: V, unit: "USD millions", source: "Form ADV Part 1, Item 5.F" },
  { key: "strategy_aum_micro_cap", label: "Micro-Cap strategy assets", value: V, unit: "USD millions", strategy: "Micro-Cap" },
  { key: "strategy_aum_small_cap_opportunities", label: "Small-Cap Opportunities strategy assets", value: V, unit: "USD millions", strategy: "Small-Cap Opportunities" },
  { key: "strategy_aum_international_opportunities", label: "International Opportunities strategy assets", value: V, unit: "USD millions", strategy: "International Opportunities" },
  { key: "strategy_aum_global_opportunities", label: "Global Opportunities strategy assets", value: V, unit: "USD millions", strategy: "Global Opportunities" },
  { key: "total_employees", label: "Total employees", value: V, unit: "people", source: "Form ADV Part 1, Item 5.A" },
  { key: "investment_professionals", label: "Investment professionals", value: V, unit: "people", source: "Form ADV Part 1, Item 5.B" },
  { key: "ownership_structure", label: "Ownership structure", value: V, source: "Form ADV Part 1, Schedule A" },
  { key: "gips_compliance_statement", label: "GIPS compliance statement", value: V },
  { key: "sec_registration_date", label: "SEC registration date", value: V },
  { key: "standard_fee_schedule", label: "Standard fee schedule", value: V, unit: "% per year" },
  { key: "representative_clients", label: "Representative clients approved for disclosure", value: V, disclosure: false },
];

const BOILERPLATE: { key: string; label: string; blocks: Block[] }[] = [
  { key: "disclosures", label: "Firm disclosures", blocks: [p(`Firm disclosure language has not been supplied. ${V}`)] },
  { key: "transmittal_letter", label: "Transmittal letter", blocks: [
    p("Oberweis Asset Management is pleased to submit the enclosed response to {rfp_title}. We appreciate the opportunity to be considered for the {strategy} mandate."),
    p("The Firm is an independent institutional equity manager specializing in micro-cap and small-cap growth and in international and global small-cap growth. Our stock-selection process, the Oberweis Aperture, applies the same eight-part filter to every company we consider."),
    p("The undersigned is authorized to submit this response on behalf of the Firm. We would welcome the opportunity to discuss it with you."),
  ] },
  { key: "certification", label: "Certification statement", blocks: [p("The undersigned certifies that, to the best of their knowledge, the information in this response is accurate and complete as of the date below, and that they are authorized to sign on behalf of Oberweis Asset Management.")] },
  { key: "gips", label: "GIPS Report and performance appendix", blocks: [p(`Attach the current GIPS Report for the proposed strategy. ${V}`)] },
  { key: "biographies", label: "Team biographies", blocks: [p(`Attach current biographies for the proposed investment team. ${V}`)] },
  { key: "form_adv", label: "Form ADV reference", blocks: [p(`State the filing date of the current Form ADV Parts 1 and 2A. ${V}`)] },
];

/** Reference data every install needs. Safe to run on each start. */
export async function seedBase(db: Db): Promise<void> {
  await db.insert(t.settings).values({ id: 1, brand: DEFAULT_BRAND, exportDefaults: DEFAULT_EXPORT }).onConflictDoNothing();
  for (const domain of env.allowedDomains) await db.insert(t.allowlist).values({ pattern: `@${domain}`, note: "Configured domain" }).onConflictDoNothing();
  if (env.bootstrapAdmin && env.bootstrapPassword) {
    if (env.bootstrapPassword.length < 12) throw new Error("BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters.");
    const [existing] = await db.select({ id: t.users.id }).from(t.users).where(eq(t.users.email, env.bootstrapAdmin));
    if (!existing) await db.insert(t.users).values({ email: env.bootstrapAdmin, name: env.bootstrapAdmin.split("@")[0]!, role: "admin", passwordHash: await hashPassword(env.bootstrapPassword) });
  }
  if (env.bootstrapAdmin) await db.insert(t.allowlist).values({ pattern: env.bootstrapAdmin, note: "First administrator", defaultRole: "admin" }).onConflictDoNothing();
  for (const b of BOILERPLATE) await db.insert(t.boilerplate).values(b).onConflictDoNothing();

  if (!(await db.select({ id: t.strategies.id }).from(t.strategies).limit(1)).length) {
    await db.insert(t.strategies).values(STRATEGIES.map((name, i) => ({ name, isFirmWide: name === "Firm-Wide", sortOrder: i })));
  }
  if (!(await db.select({ id: t.firmFacts.id }).from(t.firmFacts).limit(1)).length) {
    const ids = new Map((await db.select().from(t.strategies)).map((s) => [s.name, s.id]));
    await db.insert(t.firmFacts).values(FACTS.map(({ strategy, disclosure, ...f }) => ({ ...f, strategyId: strategy ? ids.get(strategy)! : null, approvedForDisclosure: disclosure ?? true, isPlaceholder: true })));
  }
  if (env.demoMode) {
    for (const user of DEMO_USERS) {
      const inserted = await db.insert(t.users).values(user).onConflictDoNothing().returning({ id: t.users.id });
      if (inserted[0]) await db.update(t.users).set({ passwordHash: await hashPassword(DEMO_PASSWORD) }).where(eq(t.users.id, inserted[0].id));
    }
  }
}
