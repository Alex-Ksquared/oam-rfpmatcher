import { z } from "zod";
import { DOCUMENT_TYPES } from "@/lib/types";
import { route } from "@/server/api";
import { dateField } from "@/server/bank/schemas";
import { AppError } from "@/server/errors";
import { createSourceDocument } from "@/server/ingest/documents";
import { getSettings } from "@/server/settings";

const blank = <S extends z.ZodType>(schema: S) => z.union([z.literal("").transform(() => undefined), schema]).optional();
const Fields = z.object({
  kind: z.enum(["bank", "new_rfp"]), text: z.string().max(5_000_000, "This text is too long. Upload it as a file instead.").optional(),
  title: blank(z.string().max(300)), prospect: blank(z.string().max(200)), consultant: blank(z.string().max(200)), rfpId: blank(z.string().max(120)), strategyId: blank(z.uuid()), customStrategy: blank(z.string().max(120)),
  asOfDate: blank(dateField), dueDate: blank(dateField), contact: blank(z.string().max(300)), docType: blank(z.enum(DOCUMENT_TYPES)), batchId: blank(z.uuid()),
});

export const POST = route({ permission: "bank.upload" }, async ({ req, user }) => {
  const { maxUploadMb } = await getSettings();
  // Refuse oversized bodies before reading them into memory.
  if (Number(req.headers.get("content-length") ?? 0) > (maxUploadMb + 1) * 1024 * 1024) throw new AppError("too_large", `This file is larger than the ${maxUploadMb} MB limit.`);
  const form = await req.formData().catch(() => { throw new AppError("bad_request", "Send the file as a form upload."); });
  const file = form.get("file");
  const { kind, text, ...meta } = Fields.parse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  let input: { filename: string; bytes: Uint8Array };
  if (file instanceof File) input = { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
  else if (text?.trim()) input = { filename: "Pasted text.txt", bytes: new TextEncoder().encode(text) };
  else throw new AppError("bad_request", "Choose a file or paste some text.");
  const { id, batchId, title, filename, parseStatus } = await createSourceDocument({ kind, ...input, meta, userId: user.id });
  return { document: { id, batchId, title, filename, parseStatus } };
});
