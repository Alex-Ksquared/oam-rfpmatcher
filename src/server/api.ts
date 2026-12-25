import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { Permission } from "@/lib/permissions";
import { assertCan, getCurrentUser, type CurrentUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";

type Ctx<B, Q> = { user: CurrentUser; params: Record<string, string>; body: B; query: Q; req: NextRequest };
type Options<B extends z.ZodType, Q extends z.ZodType> = { permission?: Permission; body?: B; query?: Q };

/**
 * Wraps a route handler with authentication, a role check, zod validation and typed JSON errors.
 * Return plain data for a JSON response, or a Response for anything else.
 *
 *   export const PATCH = route({ permission: "bank.edit", body: Schema }, async ({ user, params, body }) => …)
 */
export function route<B extends z.ZodType = z.ZodUndefined, Q extends z.ZodType = z.ZodUndefined>(
  options: Options<B, Q>,
  handler: (ctx: Ctx<z.output<B>, z.output<Q>>) => Promise<unknown>,
) {
  return async (req: NextRequest, { params }: { params: Promise<Record<string, string>> }): Promise<Response> => {
    try {
      assertSameOrigin(req);
      const user = await getCurrentUser();
      if (!user) throw new AppError("unauthorized", "Sign in to continue.");
      if (options.permission) assertCan(user, options.permission);
      const ids = (await params) ?? {};
      for (const [key, value] of Object.entries(ids)) {
        if (!z.uuid().safeParse(value).success) throw new AppError("not_found", `No record matches this ${key}.`);
      }
      const body = options.body ? options.body.parse(await req.json().catch(() => { throw new AppError("bad_request", "The request body must be JSON."); })) : undefined;
      const query = options.query ? options.query.parse(Object.fromEntries(req.nextUrl.searchParams)) : undefined;
      const result = await handler({ user, params: ids, body: body as z.output<B>, query: query as z.output<Q>, req });
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Blocks cross-site form posts. Session cookies are also SameSite=Lax. */
export function assertSameOrigin(req: NextRequest): void {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && new URL(origin).host !== host) throw new AppError("forbidden", "Cross-site requests are not allowed.");
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) return NextResponse.json({ error: { code: error.code, message: error.message, details: error.details } }, { status: error.status });
  if (error instanceof z.ZodError) {
    const first = error.issues[0];
    return NextResponse.json({ error: { code: "bad_request", message: first ? `${first.path.join(".") || "Request"}: ${first.message}` : "Invalid request.", details: error.issues } }, { status: 400 });
  }
  console.error(error);
  return NextResponse.json({ error: { code: "internal", message: "Something went wrong on the server. Try again." } }, { status: 500 });
}
