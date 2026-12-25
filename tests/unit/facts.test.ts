import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CATEGORIES } from "@/lib/types";
import type { CurrentUser } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { approveFact, createFact, listFacts, updateFact } from "@/server/facts";
import { SAMPLE_BANK_FILES, seedSampleBank } from "@/server/seed/sample-bank";
import { parseSampleDocument } from "@/server/seed/sample-bank-parse";

async function admin(): Promise<CurrentUser> {
  const user = (await (await getDb()).select().from(t.users)).find((u) => u.role === "admin")!;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}
const input = { key: "test_fact", label: "Test fact", value: "12", unit: "people", asOfDate: null, strategyId: null, source: null, approvedForDisclosure: true };

describe("firm facts", () => {
  it("seeds only unverified placeholders", async () => expect((await listFacts()).filter((f) => f.verified)).toEqual([]));
  it("needs approval, and loses it on any edit", async () => {
    const user = await admin();
    const id = await createFact(user, input);
    const get = async () => (await listFacts()).find((f) => f.id === id)!;
    expect(await get()).toMatchObject({ verified: false, reason: "Not approved" });
    await approveFact(user, id);
    expect((await get()).verified).toBe(true);
    await updateFact(user, id, { ...input, value: "13" });
    expect(await get()).toMatchObject({ verified: false, approvedAt: null });
  });
  it("refuses to approve a placeholder or a duplicate key", async () => {
    const user = await admin();
    const aum = (await listFacts()).find((f) => f.key === "firm_aum")!;
    await expect(approveFact(user, aum.id)).rejects.toMatchObject({ code: "blocked" });
    await expect(createFact(user, { ...input, key: "firm_aum" })).rejects.toMatchObject({ code: "conflict" });
  });
});

describe("sample bank", () => {
  const docs = SAMPLE_BANK_FILES.map((f) => parseSampleDocument(readFileSync(`samples/bank/${f}`, "utf8")));
  const pairs = docs.flatMap((d) => d.pairs);
  it("holds 60 to 80 complete pairs across the categories", () => {
    expect(pairs.length).toBeGreaterThanOrEqual(60);
    expect(pairs.length).toBeLessThanOrEqual(80);
    expect(pairs.every((p) => p.answer && p.question && p.number)).toBe(true);
    expect(CATEGORIES.filter((c) => c !== "Other" && !pairs.some((p) => p.category === c))).toEqual([]);
    expect(docs.every((d) => /\(sample\)/.test(d.title) && /\(sample\)/.test(d.prospect))).toBe(true);
  });
  it("inserts once", async () => {
    await seedSampleBank();
    await seedSampleBank();
    const db = await getDb();
    expect((await db.select().from(t.qaPairs)).length).toBe(pairs.length);
    expect((await db.select().from(t.qaPairVersions)).length).toBe(pairs.length);
  });
});
