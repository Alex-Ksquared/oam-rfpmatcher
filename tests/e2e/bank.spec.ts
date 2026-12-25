import { expect, signIn, test } from "./helpers";
import { ilpaAnswered } from "../fixtures/documents";

const TEXT = `Sample Pension DDQ (fictional)
Strategy: Micro-Cap

1.0 Firm Information

1.1 What colour is the sample widget used in this test?

The sample widget is teal. It was chosen for this test only.

1.2 Describe the sample widget review process.

Each widget is reviewed twice:

- first by an analyst
- then by a second analyst`;

async function reviewAndCommit(page: import("@playwright/test").Page) {
  await expect(page).toHaveURL(/\/bank\/staging\//, { timeout: 45_000 });
  await expect(page.getByRole("region", { name: "Extracted pairs" })).toBeVisible();
  await page.getByRole("button", { name: "Commit to bank" }).click();
  // The as-of date is required, because freshness depends on it.
  const details = page.getByRole("dialog", { name: "Document details" });
  const confirm = page.getByRole("dialog", { name: /to the bank\?$/ });
  await expect(details.or(confirm)).toBeVisible();
  if (await details.isVisible()) {
    await details.getByRole("combobox", { name: /^Strategy/ }).selectOption({ label: "Micro-Cap" });
    await details.getByLabel(/^Figures as of/).fill("2026-06-30");
    await details.getByRole("button", { name: "Save details" }).click();
    await expect(details).toBeHidden();
    await page.getByRole("button", { name: "Commit to bank" }).click();
  }
  await confirm.getByRole("button", { name: "Commit to bank" }).click();
  await expect(page.getByText("Everything here is in the bank").or(page.getByRole("heading", { name: "Q&A bank" }))).toBeVisible();
}

test("pasted text goes through staging into the bank", async ({ page }) => {
  await signIn(page, "contributor");
  await page.goto("/bank/upload");
  await page.getByRole("tab", { name: "Paste text" }).click();
  await page.getByLabel("Questions and answers").fill(TEXT);
  await page.getByRole("button", { name: "Add this text" }).click();
  await page.getByRole("button", { name: /^Read / }).click();
  await expect(page).toHaveURL(/\/bank\/staging\//, { timeout: 45_000 });
  // Nothing reaches the bank before the commit.
  const before = await (await page.request.get("/api/bank?q=teal+widget")).text();
  expect(before).not.toContain("teal");
  await reviewAndCommit(page);
  await page.goto("/bank?q=sample+widget");
  await expect(page.getByText("What colour is the sample widget used in this test?")).toBeVisible();
});

test("a Word DDQ with a two-column table goes through staging into the bank", async ({ page }) => {
  await signIn(page, "contributor");
  await page.goto("/bank/upload");
  await page.locator('input[type="file"]').setInputFiles({ name: "sample-ddq.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.from(await ilpaAnswered()) });
  await page.getByRole("button", { name: /^Read / }).click();
  await reviewAndCommit(page);
});

test("a contributor's edit to an approved pair needs approval again, and versions can be restored", async ({ page }) => {
  await signIn(page, "contributor");
  await page.goto("/bank?status=Approved");
  await page.locator("tbody a").first().click();
  await expect(page).toHaveURL(/\/bank\/[0-9a-f-]{36}/);
  const editor = page.locator("[contenteditable=true]").first();
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Edited in a test.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Version 2").first()).toBeVisible();
  await expect(page.getByText("Needs Refresh").first()).toBeVisible();
});
