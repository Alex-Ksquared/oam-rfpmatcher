import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/shell/page";
import { Badge, Button, EmptyState, Notice, PageHeader, Table, Td, Th } from "@/components/ui";
import { aiMode } from "@/server/ai";
import { AUDIT_PAGE_SIZE, getAdminData, type CalibrationReport } from "@/server/admin";
import { requireUser } from "@/server/auth/session";
import { redirectUri } from "@/server/auth/oidc";
import { env } from "@/server/env";
import { AccessPanel } from "./access-panel";
import { AdminTabs } from "./admin-tabs";
import { ReliabilityChart } from "./reliability-chart";

export const metadata: Metadata = { title: "Admin" };
const num = (n: number | null) => (n ?? 0).toLocaleString("en-US");
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const ACTIONS: Record<string, string> = { "auth.login": "Signed in", "auth.password_changed": "Changed password" };
const sentence = (action: string) => { if (ACTIONS[action]) return ACTIONS[action]; const s = action.replace(/[._]/g, " "); return s[0]!.toUpperCase() + s.slice(1); };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const user = await requireUser("admin.access");
  const params = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(params.page ?? "1", 10) || 1));
  const data = await getAdminData(page);
  const active = data.calibrations.find((c) => c.active);
  const pages = Math.max(1, Math.ceil(data.logTotal / AUDIT_PAGE_SIZE));
  const report = active?.report as CalibrationReport | undefined;

  return (
    <Page>
      <PageHeader title="Admin" />
      <AdminTabs initial={params.tab ?? "access"}
        access={<AccessPanel selfId={user.id} managedDomains={env.allowedDomains.map((d) => `@${d}`)} allowlist={data.allowlist.map((a) => ({ id: a.id, pattern: a.pattern, note: a.note, defaultRole: a.defaultRole }))} users={data.users.map((u) => ({ ...u, lastLoginAt: u.lastLoginAt ? when(u.lastLoginAt) : null }))} />}
        sso={
          <div className="max-w-2xl space-y-4 text-sm">
            <p className="flex items-center gap-2 text-base font-semibold">Single sign-on <Badge tone={env.oidc ? "strong" : "neutral"}>{env.oidc ? "On" : "Not set up"}</Badge></p>
            {env.oidc ? <p className="text-ink-2">Staff can sign in through <span className="font-mono text-ink">{env.oidc.issuer}</span>.</p> : <p className="text-ink-2">Set <code>OIDC_ISSUER</code>, <code>OIDC_CLIENT_ID</code> and <code>OIDC_CLIENT_SECRET</code> on the server, then restart. The sign-in button appears once all three are set. A SAML-only identity provider needs an OpenID Connect bridge.</p>}
            <p className="text-ink-2">Redirect address to register with the provider: <span className="break-all font-mono text-ink">{redirectUri()}</span></p>
            <p className="text-ink-2">Email sign-in links: {env.smtpUrl ? "sent by the configured mail server" : env.demoMode ? "shown on the page, because demo mode has no mail server" : "off until SMTP_URL is set"}.</p>
          </div>}
        calibration={!active ? <EmptyState title="No calibration stored yet">Match scores use a fitted curve. It appears here after the first matching run.</EmptyState> : (
          <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <h2 className="font-semibold">Active calibration <span className="font-mono text-sm font-normal text-ink-2">{active.version}</span></h2>
              <p className="mt-4 text-sm text-ink-2">Expected calibration error</p>
              <p className="tabular text-4xl font-semibold tracking-tight">{(active.ece * 100).toFixed(1)}<span className="text-lg font-normal text-ink-2"> points</span></p>
              <p className="mt-2 max-w-[52ch] text-sm text-ink-2">On average, a displayed score differs from the labeled answer by this much. Measured on {num(report?.pairs ?? active.sampleSize)} question pairs labeled exact, strong, partial or weak.</p>
              <h3 className="mb-1 mt-6 text-sm font-semibold">Curve</h3>
              <Table className="max-w-72"><thead><tr><Th className="pl-0 text-right">Raw score</Th><Th className="text-right">Displayed</Th></tr></thead><tbody>{active.points.map((p, i) => <tr key={i}><Td className="tabular py-1.5 pl-0 text-right">{p.raw.toFixed(2)}</Td><Td className="tabular py-1.5 text-right">{Math.round(p.calibrated * 100)}%</Td></tr>)}</tbody></Table>
            </div>
            <div>{report?.buckets?.length ? <ReliabilityChart buckets={report.buckets} /> : <p className="text-sm text-ink-2">This calibration has no reliability report.</p>}</div>
          </div>)}
        usage={
          <>
            {aiMode() === "demo" && <Notice className="mb-4">Demo AI makes no API calls, so nothing new is recorded. Set <code>ANTHROPIC_API_KEY</code> to use Claude.</Notice>}
            {data.usage.length === 0 ? <EmptyState title="No AI usage recorded">Tokens and cost are logged per call. Prompts and documents never are.</EmptyState> : (
              <div className="overflow-x-auto"><Table>
                <thead><tr><Th>Model</Th><Th>Purpose</Th><Th className="text-right">Calls</Th><Th className="text-right">Input tokens</Th><Th className="text-right">Cached</Th><Th className="text-right">Output tokens</Th><Th className="text-right">Cost</Th></tr></thead>
                <tbody>{data.usage.map((u) => <tr key={`${u.model}-${u.purpose}`}><Td className="font-mono">{u.model}</Td><Td>{sentence(u.purpose)}</Td><Td className="tabular text-right">{num(u.calls)}</Td><Td className="tabular text-right">{num(u.input)}</Td><Td className="tabular text-right">{num(u.cached)}</Td><Td className="tabular text-right">{num(u.output)}</Td><Td className="tabular text-right">${(u.cost ?? 0).toFixed(2)}</Td></tr>)}</tbody>
              </Table></div>)}
          </>}
        audit={
          <>
            <div className="overflow-x-auto"><Table>
              <thead><tr><Th>When (Central)</Th><Th>Who</Th><Th>Action</Th><Th>Detail</Th></tr></thead>
              <tbody>{data.log.map((e) => <tr key={e.id}><Td className="tabular whitespace-nowrap text-ink-2">{when(e.createdAt)}</Td><Td className="whitespace-nowrap">{e.by ?? "System"}</Td><Td className="whitespace-nowrap">{sentence(e.action)}</Td><Td className="break-words text-ink-2">{Object.entries(e.detail).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(", ") || "—"}</Td></tr>)}</tbody>
            </Table></div>
            <nav aria-label="Audit log pages" className="mt-4 flex items-center justify-between text-sm text-ink-2">
              <span className="tabular">Page {page} of {pages}, {num(data.logTotal)} entries</span>
              <span className="flex gap-2">
                {page > 1 && <Button asChild size="sm"><Link href={`/admin?tab=audit&page=${page - 1}`}>Newer</Link></Button>}
                {page < pages && <Button asChild size="sm"><Link href={`/admin?tab=audit&page=${page + 1}`}>Older</Link></Button>}
              </span>
            </nav>
          </>}
      />
    </Page>
  );
}
