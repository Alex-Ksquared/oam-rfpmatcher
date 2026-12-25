import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3960);
const executablePath = process.env.CHROMIUM_PATH;

/** Runs against the production build with a fresh embedded database. Run `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 900 }, trace: "retain-on-failure", launchOptions: executablePath ? { executablePath } : {} },
  webServer: {
    command: `node scripts/reset-data.mjs .data-e2e-${PORT} && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    env: { PORT: String(PORT), DATA_DIR: `.data-e2e-${PORT}`, DEMO_MODE: "1", ANTHROPIC_API_KEY: "", VOYAGE_API_KEY: "", DATABASE_URL: "" },
    timeout: 120_000,
  },
});
