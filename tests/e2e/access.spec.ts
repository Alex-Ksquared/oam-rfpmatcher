import { expect, sampleProjectId, signIn, test } from "./helpers";

test.describe("access", () => {
  test.use({ allowedStatuses: [401, 403] });

  test("signs in with a password and rejects outside domains and wrong passwords", async ({ page }) => {
    await page.goto("/bank");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText("Access is limited to Oberweis Asset Management staff.")).toBeVisible();
    const attempt = async (email: string, password: string) => {
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
    };
    await attempt("someone@example.com", "demo-access");
    await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await attempt("reviewer.demo@oberweis.net", "wrong-password");
    await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible();
    await attempt("reviewer.demo@oberweis.net", "demo-access");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  });

  test("signs in once with a magic link", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("new.person@oberweis.net");
    await page.getByRole("button", { name: "Email me a sign-in link instead" }).click();
    const link = await page.getByRole("link", { name: "Open the sign-in link" }).getAttribute("href");
    await page.goto(link!);
    await page.getByRole("button", { name: "Finish signing in" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await page.context().clearCookies();
    await page.goto(link!);
    await page.getByRole("button", { name: "Finish signing in" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
  });

  test("enforces roles on the server", async ({ page }) => {
    expect((await page.request.get("/api/bank")).status()).toBe(401);
    await signIn(page, "contributor");
    const id = await sampleProjectId(page);
    const { projects } = await (await page.request.get("/api/rfps")).json();
    expect(projects.length).toBeGreaterThan(0);
    const { questions } = await (await page.request.get(`/api/rfps/${id}/workbench`)).json();
    const drafted = questions.find((q: { status: string }) => q.status === "Drafted");
    const detail = await (await page.request.get(`/api/rfps/${id}/workbench/${drafted.id}`)).json();
    const approve = await page.request.post(`/api/rfps/${id}/questions/${drafted.id}/status`, { data: { status: "Approved", answerVersion: detail.answer.version } });
    expect(approve.status()).toBe(403);
    expect((await page.request.post("/api/facts", { data: { key: "x", label: "x", value: "x" } })).status()).toBe(403);
    expect((await page.request.patch("/api/settings", { data: { stalenessDays: 5 } })).status()).toBe(403);
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin/);
  });
});

test("every route renders in demo mode without console errors", async ({ page }) => {
  await signIn(page, "admin");
  const id = await sampleProjectId(page);
  const bank = await (await page.request.get("/api/bank")).json();
  const pairId = (bank.pairs ?? bank.items ?? bank.rows)[0].id;
  for (const url of ["/", "/bank", "/bank/upload", `/bank/${pairId}`, "/bank/duplicates", "/rfps", "/rfps/new", `/rfps/${id}`, `/rfps/${id}/review`, `/rfps/${id}/export`, "/facts", "/settings", "/admin"]) {
    const response = await page.goto(url, { waitUntil: "networkidle" });
    expect(response?.status(), url).toBe(200);
    await expect(page.locator("h1"), url).toHaveCount(1);
    await expect(page.locator("body")).not.toContainText(/lorem ipsum/i);
  }
  await expect(page.getByText("Demo AI")).toBeVisible();
  for (const tab of ["Sign-in methods", "Calibration", "AI usage", "Audit log"]) await page.getByRole("tab", { name: tab }).click();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByRole("combobox").fill("sell discipline");
  await expect(page.getByRole("dialog").getByRole("option", { name: /sell discipline/i }).first()).toBeVisible();
});
