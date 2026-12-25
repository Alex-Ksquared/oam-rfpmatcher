import "server-only";
import type { Db } from "@/server/db";
import { env } from "@/server/env";
import { seedBase } from "./base";

/** Called while the database opens, so nothing here may call getDb(). */
export async function seed(db: Db): Promise<void> {
  await seedBase(db);
}

/** Sample bank and sample RFP. Runs once the database is open, through the same services the app uses. */
export async function seedDemo(): Promise<void> {
  if (!env.demoMode) return;
  const { seedSampleBank } = await import("./sample-bank");
  const { seedSampleProject } = await import("./sample-project");
  await seedSampleBank();
  await seedSampleProject();
}
