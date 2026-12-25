import "server-only";
import type { JobContext } from "@/server/jobs";
import type { JobPayloads } from "@/server/jobs/registry";

export async function run(_payload: JobPayloads["embed"], _ctx: JobContext): Promise<Record<string, unknown>> {
  throw new Error("The embed job is not implemented yet");
}
