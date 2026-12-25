import { Badge, type Tone } from "@/components/ui";
import type { ProjectStatus } from "@/lib/types";
import { ageInDays, formatDate } from "@/lib/verify";

const STATUS: Record<ProjectStatus, { label: string; tone: Tone }> = {
  extracting: { label: "Reading document", tone: "neutral" }, extraction_failed: { label: "Couldn't read document", tone: "danger" }, review: { label: "Check questions", tone: "partial" },
  active: { label: "In progress", tone: "navy" }, submitted: { label: "Submitted", tone: "strong" }, archived: { label: "Archived", tone: "weak" },
};
export const ProjectStatusBadge = ({ status }: { status: ProjectStatus }) => <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;

/** Projects open where the next step is: extraction review first, then the workbench. */
export const projectHref = (p: { id: string; status: ProjectStatus }) => (["extracting", "extraction_failed", "review"].includes(p.status) ? `/rfps/${p.id}/review` : `/rfps/${p.id}`);

export function DueDate({ date, done }: { date: string | null; done?: boolean }) {
  if (!date) return <span className="text-ink-3">Not set</span>;
  const left = -ageInDays(date);
  const note = left < 0 ? `${-left} ${left === -1 ? "day" : "days"} overdue` : left === 0 ? "Today" : `${left} ${left === 1 ? "day" : "days"} left`;
  return (
    <>
      <span className="tabular block">{formatDate(date)}</span>
      {!done && <span className={left < 0 ? "text-xs font-medium text-danger" : left <= 7 ? "text-xs font-medium text-partial" : "text-xs text-ink-3"}>{note}</span>}
    </>
  );
}
