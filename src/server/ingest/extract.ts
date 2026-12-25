import "server-only";
import type { DocumentKind, ExtractionResult, SourceBlock } from "@/lib/types";
import { aiMode, AiUnavailableError } from "@/server/ai";
import { detectCover } from "./cover";
import { parseDocx } from "./docx";
import { unreadable, unsupported } from "./errors";
import { parsePdf } from "./pdf";
import { parseText } from "./plain-text";
import { refineWithClaude } from "./refine";
import { detectStructure } from "./structure";

export const MIME = { docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pdf: "application/pdf", txt: "text/plain" } as const;
export type FileType = keyof typeof MIME;

/** Decides the type from the content. The name only improves the error message. */
export function sniffType(bytes: Uint8Array, filename: string): FileType {
  if (!bytes.length) throw unreadable("This file is empty.");
  const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
  if (head.includes("%PDF-")) return "pdf";
  if (head.startsWith("PK\x03\x04")) {
    if (Buffer.from(bytes).includes("word/document.xml")) return "docx";
    throw unsupported(/\.(xlsx|pptx|zip)$/i.test(filename) ? `${filename.split(".").at(-1)} files can't be read here. Upload a Word document (.docx), a PDF, or paste the text.` : undefined);
  }
  if (head.startsWith("\xD0\xCF\x11\xE0")) throw unsupported("This is an older .doc file or a password-protected document. Save it as .docx without a password and upload it again.");
  if (/\.txt$|\.md$/i.test(filename) && !bytes.subarray(0, 4096).includes(0)) return "txt";
  throw unsupported();
}

export async function parseDocument(bytes: Uint8Array, type: FileType): Promise<{ blocks: SourceBlock[]; warnings: string[]; title?: string }> {
  if (type === "docx") return parseDocx(bytes);
  if (type === "pdf") return parsePdf(bytes);
  return parseText(new TextDecoder("utf-8").decode(bytes));
}

export type ExtractOptions = { userId?: string | null; progress?: (fraction: number, message?: string) => Promise<void>; /** Skips Claude even when a key is set. */ rulesOnly?: boolean };

/** Parses a document and finds its questions. Rules run first, and Claude checks them when a key is configured. */
export async function extractDocument(bytes: Uint8Array, _mime: string, filename: string, kind: DocumentKind, options: ExtractOptions = {}): Promise<ExtractionResult> {
  const type = sniffType(bytes, filename);
  await options.progress?.(0.1, "Reading the document");
  const { blocks, warnings, title } = await parseDocument(bytes, type);
  if (!blocks.some((b) => b.text.trim())) throw unreadable("No text was found in this document.");
  await options.progress?.(0.35, "Finding questions");
  let result = detectStructure(blocks, kind);
  if (aiMode() === "claude" && !options.rulesOnly) {
    try {
      result = await refineWithClaude(blocks, result, kind, { userId: options.userId, progress: (f) => options.progress?.(0.4 + f * 0.5, "Checking questions with Claude") ?? Promise.resolve() });
    } catch (error) {
      if (!(error instanceof AiUnavailableError)) throw error;
      result = { ...result, warnings: [...result.warnings, `${error.message}. Questions were found with numbering rules only, so review them closely.`] };
    }
  }
  return { blocks, questions: result.questions, cover: detectCover(blocks, result.firstQuestion, title), warnings: [...warnings, ...result.warnings] };
}
