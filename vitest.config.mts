import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)), "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)) } },
  test: { include: ["tests/unit/**/*.test.ts"], env: { DATA_DIR: "memory", DEMO_MODE: "1", ANTHROPIC_API_KEY: "", VOYAGE_API_KEY: "", DATABASE_URL: "" }, testTimeout: 60_000, hookTimeout: 120_000 },
});
