import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { getDb, t } from "@/server/db";
import { notFound } from "@/server/errors";

export type CommentView = { id: string; body: string; author: string; createdAt: string; resolved: boolean };

export async function listComments(questionId: string): Promise<CommentView[]> {
  const rows = await (await getDb()).select({ c: t.comments, author: t.users.name }).from(t.comments).leftJoin(t.users, eq(t.users.id, t.comments.userId)).where(eq(t.comments.rfpQuestionId, questionId)).orderBy(asc(t.comments.createdAt));
  return rows.map(({ c, author }) => ({ id: c.id, body: c.body, author: author ?? "Former user", createdAt: c.createdAt.toISOString(), resolved: !!c.resolvedAt }));
}
export async function addComment(questionId: string, userId: string, body: string): Promise<void> {
  await (await getDb()).insert(t.comments).values({ rfpQuestionId: questionId, userId, body });
}
export async function resolveComment(questionId: string, commentId: string, resolved: boolean): Promise<void> {
  const [row] = await (await getDb()).update(t.comments).set({ resolvedAt: resolved ? new Date() : null }).where(and(eq(t.comments.id, commentId), eq(t.comments.rfpQuestionId, questionId))).returning({ id: t.comments.id });
  if (!row) throw notFound("Comment");
}
