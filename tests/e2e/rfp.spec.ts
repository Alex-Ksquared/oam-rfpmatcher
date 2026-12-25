import type { Page } from "@playwright/test";
import { expect, sampleProjectId, signIn, test } from "./helpers";

async function intake(page: Page, fill: (page: Page) => Promise<void>) {
  await page.goto("/rfps/new");
  await fill(page);
  await page.getByRole("button", { name: "Read questions" }).click();
  await expect(page).toHaveURL(/\/rfps\/[0-9a-f-]{36}\/review/, { timeout: 30_000 });
  await expect(page.getByText("46 questions").first()).toBeVisible({ timeout: 45_000 });
}

test("a new RFP goes from upload to an approved answer", async ({ page }) => {
  await signIn(page, "reviewer");
  await intake(page, (p) => p.getByLabel("RFP file").setInputFiles("samples/rfp/sample-small-cap-growth-rfp.docx"));
  await expect(page.getByRole("region", { name: "Source document" })).toContainText("I. Summary Information");
  await page.getByRole("button", { name: "Match 46 questions" }).click();
  await expect(page).toHaveURL(/\/rfps\/[0-9a-f-]{36}$/, { timeout: 60_000 });

  await page.getByRole("navigation", { name: "Questions" }).getByText("Describe the ownership structure").click();
  const matches = page.getByRole("complementary", { name: "Top 3 historical matches" });
  await expect(matches.getByRole("img", { name: /% match/ })).toHaveCount(3);
  await expect(matches.getByText(/^(Exact|Strong|Partial|Weak)/).first()).toBeVisible();

  const editor = page.locator("[contenteditable=true]");
  await expect(editor).not.toBeEmpty();
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Yes. The Firm is registered as an investment adviser.");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("1 of 46 approved")).toBeVisible();

  // An edit after approval sends the answer back.
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" It files annually.");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("0 of 46 approved")).toBeVisible();
});

test("PDF and pasted RFPs extract the same questions as Word", async ({ page }) => {
  await signIn(page, "contributor");
  await intake(page, (p) => p.getByLabel("RFP file").setInputFiles("samples/rfp/sample-small-cap-growth-rfp.pdf"));
  const { readFileSync } = await import("node:fs");
  await intake(page, async (p) => {
    await p.getByRole("tab", { name: "Paste text" }).click();
    await p.getByLabel("RFP text").fill(readFileSync("samples/rfp/sample-small-cap-growth-rfp.txt", "utf8"));
  });
});

test("regenerate controls, shortcuts and comments work in the workbench", async ({ page }) => {
  await signIn(page, "reviewer");
  const id = await sampleProjectId(page);
  await page.goto(`/rfps/${id}`);
  const heading = page.locator("section[aria-label^='Question'] h2");
  const first = await heading.textContent();
  await page.keyboard.press("j");
  await expect(heading).not.toHaveText(first!);
  await page.keyboard.press("k");
  await expect(heading).toHaveText(first!);
  await page.keyboard.press("1");
  await expect(page.locator("#match-1")).toBeFocused();

  await page.getByRole("navigation", { name: "Questions" }).getByText(/sell discipline/i).first().click();
  const versions = page.getByRole("tab", { name: /^Versions/ });
  await expect(versions).toBeVisible();
  const count = async () => Number(/\d+/.exec((await versions.textContent())!)![0]);
  for (const step of [
    () => page.getByRole("button", { name: /^Tighten to/ }).click(),
    () => page.getByRole("button", { name: "More detailed" }).click(),
    async () => { await page.getByRole("button", { name: "Tailor for a strategy" }).click(); await page.getByRole("menuitem").first().click(); },
    async () => { await page.getByRole("button", { name: "Adopt a match verbatim" }).click(); await page.getByRole("menuitem").first().click(); },
    async () => { await page.getByLabel("Instruction for the next draft").fill("Lead with the portfolio manager's role"); await page.getByRole("button", { name: "Redraft" }).click(); },
  ]) {
    const before = await count();
    await step();
    await expect.poll(count, { timeout: 30_000 }).toBe(before + 1);
  }
  await page.getByLabel("New comment").fill("Please check with the PM.");
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByText("Please check with the PM.")).toBeVisible();
  await page.getByRole("button", { name: /^No strong prior match/ }).click();
  await page.getByRole("navigation", { name: "Questions" }).locator("li button").first().click();
  await expect(page.getByText("No strong prior match — fresh draft required").first()).toBeVisible();
});

test.describe("exports", () => {
  test.use({ allowedStatuses: [403, 422] });

  async function run(page: Page, id: string, format: string, mode: string, overrideReason?: string) {
    const res = await page.request.post(`/api/rfps/${id}/export`, { data: { format, mode, appendices: ["disclosures"], overrideReason } });
    if (!res.ok()) return { status: res.status(), file: null };
    const { jobId } = await res.json();
    await expect.poll(async () => (await (await page.request.get(`/api/jobs/${jobId}`)).json()).status, { timeout: 60_000 }).toBe("succeeded");
    const job = await (await page.request.get(`/api/jobs/${jobId}`)).json();
    return { status: 200, file: await page.request.get(`/api/exports/${job.result.exportId}/file`) };
  }

  test("client-ready export is blocked until Compliance overrides it", async ({ page }) => {
    await signIn(page, "reviewer");
    const id = await sampleProjectId(page);
    await page.goto(`/rfps/${id}/export`);
    await expect(page.getByText(/items block a client-ready export/)).toBeVisible();
    expect((await run(page, id, "docx", "client")).status).toBe(422);
    expect((await run(page, id, "docx", "client", "I want it")).status).toBeGreaterThanOrEqual(403);
    await signIn(page, "compliance");
    expect((await run(page, id, "docx", "client")).status).toBe(422);
    for (const format of ["docx", "pdf", "xlsx"]) {
      for (const [mode, label] of [["client", "ClientReady"], ["internal", "Internal"]] as const) {
        const { file } = await run(page, id, format, mode, mode === "client" ? "End-to-end test" : undefined);
        expect(file!.status()).toBe(200);
        expect(file!.headers()["content-disposition"]).toMatch(new RegExp(`OAM_RFP_Response_.+_\\d{4}-\\d{2}-\\d{2}_${label}\\.${format}`));
        expect((await file!.body()).length).toBeGreaterThan(5_000);
      }
    }
    // A finished response can go straight back into the bank as next year's source.
    const { file: pdf } = await run(page, id, "pdf", "client", "End-to-end test");
    const upload = await page.request.post("/api/uploads", { multipart: { kind: "bank", file: { name: "last-year.pdf", mimeType: "application/pdf", buffer: await pdf!.body() } } });
    const { document } = await upload.json();
    const { jobId } = await (await page.request.post(`/api/ingest/${document.id}`)).json();
    await expect.poll(async () => (await (await page.request.get(`/api/jobs/${jobId}`)).json()).status, { timeout: 60_000 }).toBe("succeeded");
    const staging = await (await page.request.get(`/api/staging/${document.batchId}`)).json();
    expect(staging.pairs.length).toBeGreaterThanOrEqual(44);

    await signIn(page, "admin");
    await page.goto("/admin");
    await page.getByRole("tab", { name: "Audit log" }).click();
    await expect(page.getByText(/overrid/i).first()).toBeVisible();
  });
});
