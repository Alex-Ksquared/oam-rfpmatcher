import "server-only";
import { getDb, queryRows, sql } from "@/server/db";

export type SearchResults = {
  rfps: { id: string; title: string; prospect: string; href: string }[];
  questions: { id: string; number: string; text: string; project: string; href: string }[];
  pairs: { id: string; number: string; text: string; source: string }[];
};

/** Prefix search for the command palette. Every word must match somewhere. */
export async function searchEverything(q: string): Promise<SearchResults> {
  const db = await getDb();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return { rfps: [], questions: [], pairs: [] };
  const all = (haystack: ReturnType<typeof sql>) => sql.join(words.map((w) => sql`${haystack} ilike ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`), sql` and `);
  const [rfps, questions, pairs] = await Promise.all([
    queryRows<{ id: string; title: string; prospect: string; status: string }>(db, sql`select id, title, prospect, status from rfp_projects where ${all(sql`(title || ' ' || prospect || ' ' || coalesce(rfp_id, ''))`)} order by updated_at desc limit 5`),
    queryRows<{ id: string; number: string; text: string; project: string; project_id: string }>(db, sql`
      select q.id, q.question_number as number, q.question_text as text, p.title as project, p.id as project_id
      from rfp_questions q join rfp_projects p on p.id = q.project_id
      where p.status in ('active', 'submitted') and ${all(sql`(q.question_number || ' ' || q.question_text)`)} order by p.updated_at desc, q.order_index limit 7`),
    queryRows<{ id: string; number: string; text: string; source: string }>(db, sql`
      select b.id, b.question_number as number, b.question_text as text, coalesce(d.title, '') as source
      from qa_pairs b left join source_documents d on d.id = b.source_document_id
      where b.compliance_status <> 'Archived' and ${all(sql`(b.question_text || ' ' || b.category || ' ' || coalesce(d.title, ''))`)} order by b.updated_at desc limit 7`),
  ]);
  return {
    rfps: rfps.map(({ status, ...r }) => ({ ...r, href: `/rfps/${r.id}${status === "review" ? "/review" : ""}` })),
    questions: questions.map(({ project_id, ...r }) => ({ ...r, href: `/rfps/${project_id}?q=${r.id}` })),
    pairs,
  };
}
