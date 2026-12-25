import "server-only";
import { asc, eq } from "drizzle-orm";
import { factVerification, hasPlaceholder } from "@/lib/verify";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { getSettings } from "@/server/settings";

export type FactDTO = {
  id: string; key: string; label: string; value: string; unit: string | null; asOfDate: string | null; strategyId: string | null; strategyName: string | null;
  source: string | null; approvedForDisclosure: boolean; approvedByName: string | null; approvedAt: string | null; isPlaceholder: boolean; verified: boolean; reason: string | null;
};
export type FactInput = { key: string; label: string; value: string; unit: string | null; asOfDate: string | null; strategyId: string | null; source: string | null; approvedForDisclosure: boolean };

export async function listFacts(): Promise<FactDTO[]> {
  const db = await getDb();
  const { stalenessDays } = await getSettings();
  const rows = await db.select({ f: t.firmFacts, strategyName: t.strategies.name, approvedByName: t.users.name }).from(t.firmFacts)
    .leftJoin(t.strategies, eq(t.strategies.id, t.firmFacts.strategyId)).leftJoin(t.users, eq(t.users.id, t.firmFacts.approvedBy)).orderBy(asc(t.firmFacts.createdAt), asc(t.firmFacts.key));
  return rows.map(({ f, strategyName, approvedByName }) => ({
    id: f.id, key: f.key, label: f.label, value: f.value, unit: f.unit, asOfDate: f.asOfDate, strategyId: f.strategyId, strategyName, source: f.source,
    approvedForDisclosure: f.approvedForDisclosure, approvedByName, approvedAt: f.approvedAt?.toISOString() ?? null, isPlaceholder: f.isPlaceholder, ...factVerification(f, stalenessDays),
  }));
}

export async function createFact(user: CurrentUser, input: FactInput): Promise<string> {
  const db = await getDb();
  await assertUnique(input);
  const [row] = await db.insert(t.firmFacts).values({ ...input, isPlaceholder: hasPlaceholder(input.value) }).returning({ id: t.firmFacts.id });
  await audit(user.id, "fact.created", "firm_fact", row!.id, { key: input.key });
  return row!.id;
}

/** Any edit clears the approval, so an approved fact always carries the value a person signed off. */
export async function updateFact(user: CurrentUser, id: string, input: FactInput): Promise<void> {
  await assertUnique(input, id);
  const [row] = await (await getDb()).update(t.firmFacts)
    .set({ ...input, isPlaceholder: hasPlaceholder(input.value), approvedBy: null, approvedAt: null, updatedAt: new Date() }).where(eq(t.firmFacts.id, id)).returning({ id: t.firmFacts.id });
  if (!row) throw notFound("Firm fact");
  await audit(user.id, "fact.updated", "firm_fact", id, { key: input.key });
}

export async function approveFact(user: CurrentUser, id: string): Promise<void> {
  const db = await getDb();
  const [fact] = await db.select().from(t.firmFacts).where(eq(t.firmFacts.id, id));
  if (!fact) throw notFound("Firm fact");
  if (hasPlaceholder(fact.value) || !fact.value.trim()) throw new AppError("blocked", "Replace the placeholder with a real value before approving.");
  await db.update(t.firmFacts).set({ approvedBy: user.id, approvedAt: new Date(), isPlaceholder: false }).where(eq(t.firmFacts.id, id));
  await audit(user.id, "fact.approved", "firm_fact", id, { key: fact.key });
}

async function assertUnique(input: FactInput, exceptId?: string): Promise<void> {
  const rows = await (await getDb()).select({ id: t.firmFacts.id, strategyId: t.firmFacts.strategyId }).from(t.firmFacts).where(eq(t.firmFacts.key, input.key));
  if (rows.some((r) => r.id !== exceptId && r.strategyId === input.strategyId)) throw new AppError("conflict", `A fact with the key "${input.key}" already exists for this strategy.`);
}
