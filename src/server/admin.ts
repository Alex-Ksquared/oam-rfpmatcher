import "server-only";
import { asc, count, desc, eq, sum } from "drizzle-orm";
import { getDb, t } from "@/server/db";

export const AUDIT_PAGE_SIZE = 50;
export type CalibrationReport = { buckets?: { range: string; count: number; meanPredicted: number; meanActual: number }[]; pairs?: number };

export async function getAdminData(auditPage: number) {
  const db = await getDb();
  const [allowlist, users, calibrations, usage, [total], log] = await Promise.all([
    db.select().from(t.allowlist).orderBy(asc(t.allowlist.pattern)),
    db.select({ id: t.users.id, name: t.users.name, email: t.users.email, role: t.users.role, status: t.users.status, lastLoginAt: t.users.lastLoginAt }).from(t.users).orderBy(asc(t.users.email)),
    db.select().from(t.calibrations).orderBy(desc(t.calibrations.active), desc(t.calibrations.createdAt)).limit(5),
    db.select({ model: t.usageLog.model, purpose: t.usageLog.purpose, calls: count(), input: sum(t.usageLog.inputTokens).mapWith(Number), output: sum(t.usageLog.outputTokens).mapWith(Number), cached: sum(t.usageLog.cacheReadTokens).mapWith(Number), cost: sum(t.usageLog.costUsd).mapWith(Number) })
      .from(t.usageLog).groupBy(t.usageLog.model, t.usageLog.purpose).orderBy(desc(sum(t.usageLog.costUsd))),
    db.select({ n: count() }).from(t.auditLog),
    db.select({ id: t.auditLog.id, action: t.auditLog.action, entityType: t.auditLog.entityType, detail: t.auditLog.detail, createdAt: t.auditLog.createdAt, by: t.users.name })
      .from(t.auditLog).leftJoin(t.users, eq(t.users.id, t.auditLog.userId)).orderBy(desc(t.auditLog.createdAt)).limit(AUDIT_PAGE_SIZE).offset((auditPage - 1) * AUDIT_PAGE_SIZE),
  ]);
  return { allowlist, users, calibrations, usage, log, logTotal: total?.n ?? 0 };
}
