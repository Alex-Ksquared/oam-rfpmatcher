import { AppError } from "@/server/errors";

type Bucket = { count: number; resetAt: number };
const store = globalThis as unknown as { __oamLimits?: Map<string, Bucket> };
const buckets = (store.__oamLimits ??= new Map());

/** Fixed-window counter held in memory, one per server process. */
export function hit(key: string, max: number, windowMs: number, now = Date.now()): void {
  if (buckets.size > 5_000) for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) { buckets.set(key, { count: 1, resetAt: now + windowMs }); return; }
  if (++bucket.count > max) {
    const minutes = Math.max(1, Math.ceil((bucket.resetAt - now) / 60_000));
    throw new AppError("rate_limited", `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`);
  }
}
export const clearLimit = (key: string): void => { buckets.delete(key); };
export const clientIp = (req: Request): string => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
