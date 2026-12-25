import { AppError } from "@/server/errors";
export const unreadable = (message: string) => new AppError("bad_request", message);
export const unsupported = (message = "Upload a Word document (.docx), a PDF, or paste the text.") => new AppError("unsupported_type", message);
