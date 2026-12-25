export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getDb } = await import("@/server/db");
  const { startWorker } = await import("@/server/jobs");
  await getDb();
  const { seedDemo } = await import("@/server/seed");
  await seedDemo();
  startWorker();
}
