import "server-only";
import { desc, eq } from "drizzle-orm";
import type { ExportFormat, ExportMode, ProjectStatus } from "@/lib/types";
import { getDb, queryRows, sql, t } from "@/server/db";
import { getSettings, strategyLabel } from "@/server/settings";

export type DashboardRfp = { id: string; title: string; prospect: string; strategy: string; status: ProjectStatus; dueDate: string | null; total: number; approved: number; drafted: number; verify: number };

export async function getDashboard() {
  const db = await getDb();
  const { stalenessDays } = await getSettings();
  const [rfps, bank, exports] = await Promise.all([
    queryRows<{ id: string; title: string; prospect: string; strategy: string | null; custom: string | null; status: ProjectStatus; due_date: string | null; total: number; approved: number; drafted: number; verify: number }>(db, sql`
      select p.id, p.title, p.prospect, s.name as strategy, p.custom_strategy as custom, p.status, p.due_date::text as due_date,
        count(q.id)::int as total,
        (count(q.id) filter (where q.status = 'Approved'))::int as approved,
        (count(q.id) filter (where q.status in ('Drafted', 'Needs SME')))::int as drafted,
        coalesce(sum(jsonb_array_length(a.verify_markers)), 0)::int as verify
      from rfp_projects p
      left join strategies s on s.id = p.strategy_id
      left join rfp_questions q on q.project_id = p.id
      left join answers a on a.rfp_question_id = q.id
      where p.status not in ('submitted', 'archived')
      group by p.id, s.name order by p.due_date asc nulls last, p.created_at desc limit 12`),
    queryRows<{ total: number; stale: number; refresh: number; approved: number; no_owner: number }>(db, sql`
      select count(*)::int as total,
        (count(*) filter (where jsonb_array_length(staleness_reasons) > 0 and (as_of_date is null or current_date - as_of_date > ${stalenessDays}::int)))::int as stale,
        (count(*) filter (where compliance_status = 'Needs Refresh'))::int as refresh,
        (count(*) filter (where compliance_status = 'Approved'))::int as approved,
        (count(*) filter (where owner_id is null))::int as no_owner
      from qa_pairs where compliance_status <> 'Archived'`),
    db.select({ id: t.exportsTable.id, filename: t.exportsTable.filename, format: t.exportsTable.format, mode: t.exportsTable.mode, createdAt: t.exportsTable.createdAt, projectId: t.exportsTable.projectId, by: t.users.name })
      .from(t.exportsTable).leftJoin(t.users, eq(t.users.id, t.exportsTable.createdBy)).orderBy(desc(t.exportsTable.createdAt)).limit(6),
  ]);
  return {
    stalenessDays,
    rfps: rfps.map(({ due_date, strategy, custom, ...r }): DashboardRfp => ({ ...r, strategy: strategyLabel(strategy, custom), dueDate: due_date })),
    bank: bank[0]!,
    exports: exports as { id: string; filename: string; format: ExportFormat; mode: ExportMode; createdAt: Date; projectId: string; by: string | null }[],
  };
}
