import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { OIDC_COOKIE, startOidc } from "@/server/auth/oidc";
import { env } from "@/server/env";

export async function GET(): Promise<Response> {
  try {
    const { url, flow } = await startOidc();
    (await cookies()).set(OIDC_COOKIE, JSON.stringify(flow), { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https://"), path: "/api/auth/oidc", maxAge: 600 });
    return NextResponse.redirect(url);
  } catch (error) {
    console.error("Single sign-on could not start:", error instanceof Error ? error.message : error);
    return NextResponse.redirect(`${env.appUrl}/login?error=sso`);
  }
}
