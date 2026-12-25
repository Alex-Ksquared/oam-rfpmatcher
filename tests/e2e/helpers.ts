import { expect, test as base, type Page } from "@playwright/test";
import type { Role } from "../../src/lib/types";

/** Fails any test whose pages log console errors, except for HTTP statuses a test expects. */
export const test = base.extend<{ allowedStatuses: number[]; watch: void }>({
  allowedStatuses: [[], { option: true }],
  watch: [async ({ page, allowedStatuses }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (allowedStatuses.some((s) => m.text().includes(`status of ${s}`))) return;
      errors.push(`${page.url()}: ${m.text()}`);
    });
    await use();
    expect(errors).toEqual([]);
  }, { auto: true }],
});
export { expect };

const LABEL: Record<Role, string> = { contributor: "Contributor", reviewer: "Reviewer / SME", compliance: "Compliance", admin: "Admin" };
export async function signIn(page: Page, role: Role) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: LABEL[role], exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}
export async function sampleProjectId(page: Page): Promise<string> {
  const { projects } = await (await page.request.get("/api/rfps")).json();
  return projects.find((p: { title: string; approved: number }) => p.title.includes("Domestic Small-Cap Growth") && p.approved > 0).id;
}
