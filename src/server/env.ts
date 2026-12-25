import "server-only";
import path from "node:path";

const bool = (v: string | undefined) => (v === undefined || v === "" ? undefined : /^(1|true|yes|on)$/i.test(v));
const read = (key: string) => process.env[key]?.trim() || undefined;

export const env = {
  get databaseUrl() { return read("DATABASE_URL"); },
  get dataDir() { return read("DATA_DIR") ?? path.join(process.cwd(), ".data"); },
  get appUrl() { return (read("APP_URL") ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, ""); },
  /** Demo logins and sample data. Off in production unless it is switched on explicitly. */
  get demoMode() { return bool(process.env.DEMO_MODE) ?? process.env.NODE_ENV !== "production"; },
  get anthropicKey() { return read("ANTHROPIC_API_KEY"); },
  get fastModel() { return read("CLAUDE_FAST_MODEL") ?? "claude-haiku-5-5"; },
  get draftModel() { return read("CLAUDE_DRAFT_MODEL") ?? "claude-opus-5-6"; },
  get voyageKey() { return read("VOYAGE_API_KEY"); },
  get voyageModel() { return read("VOYAGE_MODEL"); },
  get smtpUrl() { return read("SMTP_URL"); },
  get mailFrom() { return read("MAIL_FROM") ?? "OAM RFP Matcher <no-reply@oberweis.net>"; },
  get oidc() {
    const issuer = read("OIDC_ISSUER"), clientId = read("OIDC_CLIENT_ID"), clientSecret = read("OIDC_CLIENT_SECRET");
    return issuer && clientId && clientSecret ? { issuer, clientId, clientSecret } : null;
  },
  get allowedDomains() { return (read("ALLOWED_EMAIL_DOMAINS") ?? "oberweis.net").split(",").map((d) => d.trim().toLowerCase().replace(/^@/, "")).filter(Boolean); },
  get bootstrapAdmin() { return read("BOOTSTRAP_ADMIN_EMAIL")?.toLowerCase(); },
  /** Lets the first admin sign in when neither email nor SSO is configured yet. */
  get bootstrapPassword() { return read("BOOTSTRAP_ADMIN_PASSWORD"); },
  get s3() {
    const bucket = read("S3_BUCKET");
    return bucket ? { bucket, endpoint: read("S3_ENDPOINT"), region: read("S3_REGION") ?? "us-east-1", accessKeyId: read("S3_ACCESS_KEY_ID"), secretAccessKey: read("S3_SECRET_ACCESS_KEY") } : null;
  },
  get chromiumPath() { return read("CHROMIUM_PATH"); },
};
