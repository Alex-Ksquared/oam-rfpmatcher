import "server-only";
import type { Configuration } from "openid-client";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { findOrCreateUser } from "./access";
import type { CurrentUser } from "./session";

export type OidcFlow = { state: string; nonce: string; verifier: string };
export const OIDC_COOKIE = "oam_oidc";
export const redirectUri = () => `${env.appUrl}/api/auth/oidc/callback`;

let discovered: Promise<Configuration> | undefined;
async function configuration(): Promise<Configuration> {
  const settings = env.oidc;
  if (!settings) throw new AppError("not_found", "Single sign-on is not configured.");
  const { discovery } = await import("openid-client");
  discovered ??= discovery(new URL(settings.issuer), settings.clientId, settings.clientSecret).catch((error) => { discovered = undefined; throw error; });
  return discovered;
}

export async function startOidc(): Promise<{ url: string; flow: OidcFlow }> {
  const client = await import("openid-client");
  const config = await configuration();
  const flow = { state: client.randomState(), nonce: client.randomNonce(), verifier: client.randomPKCECodeVerifier() };
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri(), scope: "openid email profile", state: flow.state, nonce: flow.nonce,
    code_challenge: await client.calculatePKCECodeChallenge(flow.verifier), code_challenge_method: "S256",
  });
  return { url: url.href, flow };
}

export async function finishOidc(search: string, flow: OidcFlow): Promise<CurrentUser> {
  const { authorizationCodeGrant } = await import("openid-client");
  // Rebuilt from APP_URL so a reverse proxy's internal host never reaches the provider.
  const tokens = await authorizationCodeGrant(await configuration(), new URL(`${redirectUri()}${search}`), {
    expectedState: flow.state, expectedNonce: flow.nonce, pkceCodeVerifier: flow.verifier, idTokenExpected: true,
  });
  const claims = tokens.claims();
  const email = typeof claims?.email === "string" ? claims.email : null;
  if (!claims || !email || claims.email_verified === false) throw new AppError("forbidden", "Your single sign-on account has no verified email address.");
  return findOrCreateUser(email, { ssoSubject: claims.sub, name: typeof claims.name === "string" ? claims.name : undefined });
}
