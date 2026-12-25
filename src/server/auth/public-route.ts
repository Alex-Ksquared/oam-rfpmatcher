import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { assertSameOrigin, errorResponse } from "@/server/api";
import { AppError } from "@/server/errors";

/** Like `route()`, for the few endpoints that run before sign-in. */
export const publicRoute = <S extends z.ZodType>(schema: S, handler: (body: z.output<S>, req: NextRequest) => Promise<unknown>) => async (req: NextRequest): Promise<Response> => {
  try {
    assertSameOrigin(req);
    const json = await req.json().catch(() => { throw new AppError("bad_request", "The request body must be JSON."); });
    return NextResponse.json((await handler(schema.parse(json), req)) ?? { ok: true });
  } catch (error) { return errorResponse(error); }
};
