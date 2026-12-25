import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { can } from "@/lib/permissions";
import { assertAllowed, findOrCreateUser, matchAllowlist } from "@/server/auth/access";
import { checkPassword, redeemLoginLink, sendLoginLink } from "@/server/auth/login";
import { hit } from "@/server/auth/rate-limit";
import { getDb, t } from "@/server/db";
import { DEMO_PASSWORD, DEMO_USERS } from "@/server/seed/base";

const entries = [{ pattern: "@oberweis.net", defaultRole: "contributor" as const }, { pattern: "lead@oberweis.net", defaultRole: "admin" as const }, { pattern: "guest@partner.example", defaultRole: "reviewer" as const }];

describe("allowlist matching", () => {
  it.each([
    ["a@oberweis.net", "contributor"], ["  A@Oberweis.NET ", "contributor"], ["lead@oberweis.net", "admin"], ["guest@partner.example", "reviewer"],
    ["other@partner.example", null], ["a@oberweis.net.evil.com", null], ["a@evil-oberweis.net", null], ["a@sub.oberweis.net", null], ["x@evil.com,a@oberweis.net", null], ["a@evil.com@oberweis.net", null], ["@oberweis.net", null], ["", null],
  ])("%s", (email, role) => expect(matchAllowlist(email, entries)?.defaultRole ?? null).toBe(role));
});

describe("sign-in", () => {
  beforeEach(async () => { await getDb(); });
  it("rejects addresses outside the allowlist", () => expect(assertAllowed("someone@gmail.com")).rejects.toMatchObject({ code: "forbidden" }));
  it("checks passwords and gives the same answer for unknown people", async () => {
    await expect(checkPassword(DEMO_USERS[0]!.email, DEMO_PASSWORD)).resolves.toMatchObject({ role: "contributor" });
    const wrong = await checkPassword(DEMO_USERS[0]!.email, "nope").catch((e: Error) => e.message);
    const unknown = await checkPassword("nobody@oberweis.net", "nope").catch((e: Error) => e.message);
    expect(wrong).toBe(unknown);
  });
  it("creates a person from a sign-in link, once", async () => {
    const { demoLink } = await sendLoginLink("New.Person@oberweis.net");
    const token = new URL(demoLink!, "http://x").searchParams.get("token")!;
    await expect(redeemLoginLink(token)).resolves.toMatchObject({ email: "new.person@oberweis.net", name: "New Person", role: "contributor" });
    await expect(redeemLoginLink(token)).rejects.toMatchObject({ code: "unauthorized" });
  });
  it("rejects expired links", async () => {
    const { demoLink } = await sendLoginLink("late@oberweis.net");
    await (await getDb()).update(t.loginTokens).set({ expiresAt: new Date(0) }).where(eq(t.loginTokens.email, "late@oberweis.net"));
    await expect(redeemLoginLink(new URL(demoLink!, "http://x").searchParams.get("token")!)).rejects.toMatchObject({ code: "unauthorized" });
  });
  it("refuses a second single sign-on identity for the same email", async () => {
    await findOrCreateUser("sso@oberweis.net", { ssoSubject: "one" });
    await expect(findOrCreateUser("sso@oberweis.net", { ssoSubject: "two" })).rejects.toMatchObject({ code: "forbidden" });
  });
  it("blocks disabled accounts", async () => {
    const user = await findOrCreateUser("gone@oberweis.net");
    await (await getDb()).update(t.users).set({ status: "disabled" }).where(eq(t.users.id, user.id));
    await expect(findOrCreateUser("gone@oberweis.net")).rejects.toMatchObject({ code: "forbidden" });
  });
});

it("limits repeated attempts and resets after the window", () => {
  for (let i = 0; i < 3; i++) hit("k", 3, 1_000, 0);
  expect(() => hit("k", 3, 1_000, 500)).toThrow(/Too many attempts/);
  expect(() => hit("k", 3, 1_000, 1_001)).not.toThrow();
});

it("keeps approvals and overrides with the right roles", () => {
  expect(can("contributor", "answer.approve")).toBe(false);
  expect(can("reviewer", "answer.approve")).toBe(true);
  expect(can("admin", "export.override")).toBe(false);
  expect(can("compliance", "export.override")).toBe(true);
});
