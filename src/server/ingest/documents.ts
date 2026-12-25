import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { DocumentKind, DocumentType } from "@/lib/types";
import { audit } from "@/server/audit";
import { getDb, t } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { enqueue } from "@/server/jobs";
import { getSettings } from "@/server/settings";
import { storage } from "@/server/storage";
import { MIME, sniffType } from "./extract";

export type DocumentMeta = Partial<{ title: string; prospect: string; consultant: string; rfpId: string; strategyId: string; customStrategy: string; asOfDate: string; dueDate: string; docType: DocumentType; batchId: string; contact: string }>;

/** Checks and stores an upload. Nothing is parsed until the ingest job runs. */
export async function createSourceDocument(input: { kind: DocumentKind; filename: string; bytes: Uint8Array; meta?: DocumentMeta; userId: string | null; isSample?: boolean }) {
  const { maxUploadMb } = await getSettings();
  if (input.bytes.byteLength > maxUploadMb * 1024 * 1024) throw new AppError("too_large", `${input.filename} is larger than the ${maxUploadMb} MB limit.`);
  const type = sniffType(input.bytes, input.filename);
  const db = await getDb();
  const id = randomUUID();
  // Strip control characters and path separators from a name supplied by the browser.
  const filename = input.filename.replace(/[\u0000-\u001f\u007f\\/]+/g, " ").trim().slice(-180) || `document.${type}`;
  const storageKey = `originals/${id}/original.${type}`;
  await storage().put(storageKey, input.bytes, MIME[type]);
  const { batchId, title, ...meta } = input.meta ?? {};
  const [document] = await db.insert(t.sourceDocuments).values({
    id, kind: input.kind, batchId: batchId || randomUUID(), filename, mime: MIME[type], byteSize: input.bytes.byteLength, storageKey,
    title: title?.trim() || filename.replace(/\.[^.]+$/, ""), uploadedBy: input.userId, isSample: input.isSample ?? false,
    ...Object.fromEntries(Object.entries(meta).filter(([, v]) => v)),
  }).returning();
  await audit(input.userId, "document.uploaded", "source_document", id, { kind: input.kind, type, bytes: input.bytes.byteLength });
  return document!;
}

export async function getDocument(id: string) {
  const [document] = await (await getDb()).select().from(t.sourceDocuments).where(eq(t.sourceDocuments.id, id));
  if (!document) throw notFound("Document");
  return document;
}

/** Starts, or restarts, parsing. */
export async function startIngest(documentId: string, userId: string | null): Promise<string> {
  const document = await getDocument(documentId);
  if (document.parseStatus === "committed") throw new AppError("conflict", "This document is already in the bank.");
  if (document.parseStatus === "parsing") throw new AppError("conflict", "This document is already being read.");
  await (await getDb()).update(t.sourceDocuments).set({ parseStatus: "parsing", parseError: null }).where(eq(t.sourceDocuments.id, documentId));
  return enqueue("ingest", { documentId }, { userId });
}
