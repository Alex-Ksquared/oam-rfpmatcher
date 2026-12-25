"use client";
import { CircleAlert, CircleCheck, CircleDashed, Clock, PencilLine, UserRoundSearch } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { listLabels } from "@/lib/blocks";
import { BANDS, bandFor } from "@/lib/score";
import { freshnessReason } from "@/lib/staleness";
import type { Block, ComplianceStatus, Freshness, Inline, MatchBand, QuestionStatus } from "@/lib/types";
import { VERIFY_PATTERN } from "@/lib/verify";
import { Badge, Tooltip, type Tone } from "./ui";

const BAND_COLOR: Record<MatchBand, string> = { exact: "var(--color-exact)", strong: "var(--color-strong)", partial: "var(--color-partial)", weak: "var(--color-weak)" };

/**
 * The match score, drawn as an eight-blade aperture that opens as the match gets closer.
 * Eight blades for the eight parts of the Oberweis Aperture.
 */
export function ApertureScore({ score, size = 56, preliminary }: { score: number | null; size?: number; preliminary?: boolean }) {
  const band = score === null ? "weak" : bandFor(score);
  const color = BAND_COLOR[band];
  const open = (score ?? 0) / 100;
  const outer = 30, inner = 6 + open * 15;
  const at = (r: number, deg: number) => { const a = (deg * Math.PI) / 180; return `${(32 + r * Math.cos(a)).toFixed(2)} ${(32 + r * Math.sin(a)).toFixed(2)}`; };
  const blades = Array.from({ length: 8 }, (_, i) => {
    const a = i * 45 - 90;
    return `M${at(outer, a + 1.5)} A${outer} ${outer} 0 0 1 ${at(outer, a + 43.5)} L${at(inner, a + 78)} L${at(inner, a + 33)} Z`;
  });
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={score === null ? "No match" : `${score}% match${preliminary ? ", preliminary" : ""}`}>
      <svg viewBox="0 0 64 64" className="absolute inset-0" aria-hidden>
        {blades.map((d, i) => <path key={i} d={d} fill={color} fillOpacity={score === null ? 0.12 : i / 8 < open ? 0.9 : 0.16} />)}
        <circle cx="32" cy="32" r={Math.max(inner, 17.5)} fill="var(--color-surface)" />
      </svg>
      <span className="tabular relative font-semibold" style={{ color, fontSize: size * 0.25 }} aria-hidden>{score === null ? "–" : score}</span>
    </span>
  );
}
export function BandBadge({ band, preliminary }: { band: MatchBand; preliminary?: boolean }) {
  return <Badge tone={band}>{BANDS[band].label}{preliminary && " (preliminary)"}</Badge>;
}

const FRESH_TONE: Record<Freshness, Tone> = { Fresh: "strong", Aging: "partial", Stale: "danger" };
export function FreshnessBadge({ freshness, asOfDate, reasons }: { freshness: Freshness; asOfDate: string | null; reasons: string[] }) {
  return (
    <Tooltip content={freshnessReason(asOfDate, reasons, freshness)}>
      <Badge tone={FRESH_TONE[freshness]} tabIndex={0}><Clock aria-hidden />{freshness}</Badge>
    </Tooltip>
  );
}
export const ComplianceBadge = ({ status }: { status: ComplianceStatus }) => <Badge tone={status === "Approved" ? "strong" : status === "Archived" ? "weak" : "partial"}>{status}</Badge>;

const STATUS: Record<QuestionStatus, { tone: Tone; icon: ReactNode }> = {
  Unreviewed: { tone: "neutral", icon: <CircleDashed aria-hidden /> },
  Drafted: { tone: "navy", icon: <PencilLine aria-hidden /> },
  "Needs SME": { tone: "partial", icon: <UserRoundSearch aria-hidden /> },
  Approved: { tone: "strong", icon: <CircleCheck aria-hidden /> },
};
export const StatusChip = ({ status, className }: { status: QuestionStatus; className?: string }) => <Badge tone={STATUS[status].tone} className={className}>{STATUS[status].icon}{status}</Badge>;
export const NoStrongMatchBadge = () => <Badge tone="partial"><CircleAlert aria-hidden />No strong prior match — fresh draft required</Badge>;
/** Question numbers exactly as the prospect issued them. */
export const QuestionNumber = ({ children, className }: { children: string; className?: string }) => <span className={cn("tabular whitespace-nowrap font-mono text-[0.92em] font-medium text-ink-2", className)}>{children || "—"}</span>;

/** Highlights [VERIFY: …] markers inside plain text. */
export function VerifyText({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(VERIFY_PATTERN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<mark key={m.index} className="verify-mark">{m[0]}</mark>);
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}
const Runs = ({ runs }: { runs: Inline[] }) => (
  <>{runs.map((r, i) => <span key={i} className={cn(r.bold && "font-semibold", r.italic && "italic", r.underline && "underline") || undefined}><VerifyText text={r.text} /></span>)}</>
);
export const isNumeric = (s: string) => /^[-(]?[$€£]?\s?\d[\d,.]*\s?(?:%|bps|[MBK]|mm|bn)?\)?$/i.test(s.trim());

export function BlockView({ blocks, className }: { blocks: Block[]; className?: string }) {
  return (
    <div className={cn("answer", className)}>
      {blocks.map((b, i) => {
        if (b.type === "paragraph") return <p key={i}><Runs runs={b.runs} /></p>;
        if (b.type === "list") {
          const labels = listLabels(b);
          return <ul key={i} className="!list-none !pl-0">{b.items.map((item, j) => <li key={j} className="flex gap-2" style={{ paddingLeft: `${0.4 + item.level * 1.3}em` }}><span className="tabular shrink-0" aria-hidden={!b.ordered}>{labels[j]}</span><span><Runs runs={item.runs} /></span></li>)}</ul>;
        }
        const body = b.header ? b.rows.slice(1) : b.rows;
        return (
          <div key={i} className="tableWrapper">
            <table>
              {b.caption && <caption className="pb-1 text-left font-medium">{b.caption}</caption>}
              {b.header && <thead><tr>{b.rows[0]!.map((c, j) => <th key={j} scope="col">{c}</th>)}</tr></thead>}
              <tbody>{body.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} data-numeric={isNumeric(c)} className="whitespace-pre-line"><VerifyText text={c} /></td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
