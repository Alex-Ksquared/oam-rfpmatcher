"use client";
import { useState } from "react";

type Bucket = { range: string; count: number; meanPredicted: number; meanActual: number };
const W = 460, H = 380, L = 52, B = 46, T = 14, R = 14;
const unit = (v: number) => (v > 1 ? v / 100 : v);

/** Displayed score against labeled relevance. Points on the diagonal are perfectly calibrated. */
export function ReliabilityChart({ buckets }: { buckets: Bucket[] }) {
  const [active, setActive] = useState<number | null>(null);
  const x = (v: number) => L + unit(v) * (W - L - R), y = (v: number) => H - B - unit(v) * (H - B - T);
  const shown = buckets.filter((b) => b.count > 0);
  const most = Math.max(1, ...shown.map((b) => b.count));
  const pct = (v: number) => `${Math.round(unit(v) * 100)}%`;
  const hovered = active === null ? null : shown[active];
  return (
    <figure>
      <figcaption className="mb-2 text-sm font-semibold">Displayed score against labeled relevance</figcaption>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={shown.map((b) => `Scores ${b.range}: displayed ${pct(b.meanPredicted)}, labeled ${pct(b.meanActual)}, ${b.count} pairs`).join(". ")}>
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v} className="tabular" fontSize="11" fill="var(--color-ink-3)">
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
              <text x={L - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text>
              <text x={x(v)} y={H - B + 18} textAnchor="middle">{v * 100}%</text>
            </g>
          ))}
          <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="var(--color-line-strong)" strokeDasharray="4 4" />
          <text x={x(0.3)} y={y(0.3) - 8} transform={`rotate(${(-Math.atan2(H - B - T, W - L - R) * 180) / Math.PI} ${x(0.3)} ${y(0.3) - 8})`} fontSize="11" fill="var(--color-ink-3)">Perfect calibration</text>
          <polyline points={shown.map((b) => `${x(b.meanPredicted)},${y(b.meanActual)}`).join(" ")} fill="none" stroke="var(--color-navy)" strokeWidth="2" strokeLinejoin="round" />
          {shown.map((b, i) => <circle key={b.range} cx={x(b.meanPredicted)} cy={y(b.meanActual)} r={4 + 5 * Math.sqrt(b.count / most)} fill="var(--color-navy)" stroke="var(--color-surface)" strokeWidth="2" />)}
          {shown.map((b, i) => <circle key={`hit-${b.range}`} cx={x(b.meanPredicted)} cy={y(b.meanActual)} r="18" fill="transparent" onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} />)}
          <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--color-ink-2)">Average displayed score</text>
          <text x={14} y={(T + H - B) / 2} textAnchor="middle" fontSize="12" fill="var(--color-ink-2)" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>Average labeled relevance</text>
        </svg>
        {hovered && <div className="pointer-events-none absolute rounded-sm bg-navy px-2.5 py-1.5 text-xs text-white" style={{ left: `${(x(hovered.meanPredicted) / W) * 100}%`, top: `${(y(hovered.meanActual) / H) * 100}%`, transform: `translate(${unit(hovered.meanPredicted) > 0.6 ? "-110%" : "14px"}, -50%)` }}><p className="font-semibold">Scores {hovered.range}</p><p className="tabular">Displayed {pct(hovered.meanPredicted)}, labeled {pct(hovered.meanActual)}</p><p className="tabular">{hovered.count} pairs</p></div>}
      </div>
      <p className="mt-1 text-xs text-ink-3">Larger points hold more pairs.</p>
    </figure>
  );
}
