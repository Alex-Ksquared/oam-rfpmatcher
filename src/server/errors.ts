export type ErrorCode = "bad_request" | "unauthorized" | "forbidden" | "not_found" | "conflict" | "too_large" | "unsupported_type" | "rate_limited" | "blocked" | "internal";
const STATUS: Record<ErrorCode, number> = { bad_request: 400, unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409, too_large: 413, unsupported_type: 415, rate_limited: 429, blocked: 422, internal: 500 };

export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message: string, readonly details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = STATUS[code];
  }
}
export const notFound = (what: string) => new AppError("not_found", `${what} not found.`);
