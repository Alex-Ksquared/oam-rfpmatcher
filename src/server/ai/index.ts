import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { getDb, t } from "@/server/db";
import { env } from "@/server/env";

/** "demo" means no API key: callers use their deterministic fallback and never call `structured`. */
export const aiMode = (): "claude" | "demo" => (env.anthropicKey ? "claude" : "demo");

/** The service could not be used. Callers fall back to retrieval-only scores or leave the job to retry. */
export class AiUnavailableError extends Error { constructor(message: string, readonly retryable = true) { super(message); this.name = "AiUnavailableError"; } }

export type StructuredRequest<S extends z.ZodType> = {
  purpose: "extraction" | "classification" | "rerank" | "draft" | "summary" | "calibration";
  /** `fast` for extraction and tagging, `draft` for rerank rationales and answers. */
  tier: "fast" | "draft";
  /** Stable instructions. Cached between calls, so keep per-request details in `prompt`. */
  system: string;
  prompt: string;
  schema: S;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  userId?: string | null;
};

// USD per million tokens: input, output, cache read, cache write.
const PRICES: Record<string, [number, number, number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5, 0.01, 0.125],
  "claude-sonnet-5-6": [2, 10, 0.1, 2.5],
  "claude-opus-5-6": [4, 20, 0.2, 5],
};

let client: Anthropic | undefined;

export async function structured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<z.output<S>> {
  if (aiMode() === "demo") throw new AiUnavailableError("No Claude API key is configured", false);
  client ??= new Anthropic({ apiKey: env.anthropicKey });
  const model = req.tier === "fast" ? env.fastModel : env.draftModel;
  let failure = "";
  // A schema miss or cut-off reply can succeed on a second try; transport retries are the SDK's job.
  for (let attempt = 0; attempt < 2; attempt++) {
    let message: Anthropic.Message;
    try {
      message = await client.messages
        .stream({
          model,
          max_tokens: req.maxTokens ?? 32_000,
          system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: req.prompt }],
          output_config: { effort: req.effort ?? "medium", format: zodOutputFormat(req.schema) },
        })
        .finalMessage();
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new AiUnavailableError("Claude rejected the API key. Check ANTHROPIC_API_KEY.", false);
      if (error instanceof Anthropic.RateLimitError) throw new AiUnavailableError("Claude is rate limiting requests");
      if (error instanceof Anthropic.BadRequestError) throw new AiUnavailableError(`Claude rejected the request: ${error.message}`, false);
      if (error instanceof Anthropic.APIError) throw new AiUnavailableError(`Claude is unavailable (${error.status ?? "network error"})`);
      failure = "the reply was not valid JSON";
      continue;
    }
    await logUsage(req, model, message.usage);
    if (message.stop_reason === "refusal") throw new AiUnavailableError("Claude declined this request", false);
    if (message.stop_reason !== "end_turn") { failure = `the reply stopped early (${message.stop_reason})`; continue; }
    const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    try {
      const parsed = req.schema.safeParse(JSON.parse(text));
      if (parsed.success) return parsed.data;
      failure = "the reply did not match the expected format";
    } catch { failure = "the reply was not valid JSON"; }
  }
  throw new AiUnavailableError(`Claude did not return a usable result: ${failure}`);
}

async function logUsage(req: { purpose: string; userId?: string | null }, model: string, usage: Anthropic.Usage): Promise<void> {
  const price = PRICES[model] ?? PRICES["claude-opus-5-6"]!;
  const cacheRead = usage.cache_read_input_tokens ?? 0, cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const costUsd = (usage.input_tokens * price[0] + usage.output_tokens * price[1] + cacheRead * price[2] + cacheWrite * price[3]) / 1e6;
  await (await getDb()).insert(t.usageLog).values({ userId: req.userId ?? null, purpose: req.purpose, model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite, costUsd });
}
