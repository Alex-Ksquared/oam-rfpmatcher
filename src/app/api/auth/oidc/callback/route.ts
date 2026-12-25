import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { recordLogin } from "@/server/auth/login";
import { finishOidc, OIDC_COOKIE, type OidcFlow } from "@/server/auth/oidc";
import { createSession } from "@/server/auth/session";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";

export async function GET(req: NextRequest): Promise<Response> {
  const jar = await cookies();
  const saved = jar.get(OIDC_COOKIE)?.value;
  jar.delete({ name: OIDC_COOKIE, path: "/api/auth/oidc" });
  try {
    if (!saved) throw new Error("The sign-in attempt expired");
    const user = await finishOidc(req.nextUrl.search, JSON.parse(saved) as OidcFlow);
    await createSession(user.id);
    await recordLogin(user, "sso");
    return NextResponse.redirect(`${env.appUrl}/`);
  } catch (error) {
    console.error("Single sign-on failed:", error instanceof Error ? error.message : error);
    return NextResponse.redirect(`${env.appUrl}/login?error=${error instanceof AppError && error.code === "forbidden" ? "denied" : "sso"}`);
  }
}
