import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { squash } from "@/lib/text";
import type { SourceBlock } from "@/lib/types";
import { getDb, t } from "@/server/db";
import { getProject, listQuestions, type RfpQuestion } from "./projects";

/** Finds where each question sits in the source, moving forward so repeated wording maps to the right occurrence. */
export function locateQuestions(blocks: SourceBlock[], questions: Pick<RfpQuestion, "questionText">[]): ([number, number] | null)[] {
  const flat = blocks.map((b) => squash([b.label, b.text, ...(b.rows?.flat() ?? [])].filter(Boolean).join(" ")));
  let from = 0;
  return questions.map((q) => {
    const probe = squash(q.questionText.split("\n")[0]!).slice(0, 60);
    if (!probe) return null;
    const find = (start: number) => flat.findIndex((s, i) => i >= start && s.includes(probe));
    let i = find(from);
    if (i < 0) i = find(0);
    if (i < 0) return null;
    from = i + 1;
    let end = i;
    const whole = squash(q.questionText);
    while (end + 1 < flat.length && flat[end + 1]!.length > 3 && whole.includes(flat[end + 1]!)) end++;
    return [blocks[i]!.index, blocks[end]!.index];
  });
}

export async function loadReview(projectId: string) {
  const project = await getProject(projectId);
  const db = await getDb();
  const [doc] = await db.select({ blocks: t.sourceDocuments.blocks }).from(t.sourceDocuments).where(eq(t.sourceDocuments.id, project.sourceDocumentId));
  const [job] = await db.select({ id: t.jobs.id, status: t.jobs.status, error: t.jobs.error }).from(t.jobs).where(sql`${t.jobs.type} = 'ingest' and ${t.jobs.payload}->>'documentId' = ${project.sourceDocumentId}`).orderBy(desc(t.jobs.createdAt)).limit(1);
  const questions = await listQuestions(projectId);
  const blocks = doc?.blocks ?? [];
  const ranges = locateQuestions(blocks, questions);
  return { project, blocks, questions: questions.map((q, i) => ({ ...q, range: ranges[i] ?? null })), job: job ?? null };
}
export type ReviewQuestion = Awaited<ReturnType<typeof loadReview>>["questions"][number];
