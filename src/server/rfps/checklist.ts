import { isEmpty } from "@/lib/blocks";
import { APPENDIX_LABELS, type AppendixKey, type Block, type Checklist, type ChecklistItem } from "@/lib/types";
import { factVerification, findVerifyMarkers } from "@/lib/verify";
import { figureMismatches } from "@/server/export/figures";
import type { ProjectBundle } from "@/server/export/load";

type Entry = ChecklistItem["entries"][number];

/** Every problem that matters before an export. Pure, so the API, the job and tests share one verdict. */
export function buildChecklist(bundle: ProjectBundle, options: { appendices: AppendixKey[] }, now = new Date()): Checklist {
  const { questions, facts, pairs, narrative, boilerplate, settings } = bundle;
  const days = settings.stalenessDays;
  const factById = new Map(facts.map((f) => [f.id, f]));
  const verify: Entry[] = [], notApproved: Entry[] = [], over: Entry[] = [], stale: Entry[] = [], unanswered: Entry[] = [], mismatch: Entry[] = [];

  for (const q of questions) {
    const entry = (detail: string): Entry => ({ questionId: q.id, questionNumber: q.number, detail });
    const blocks = q.answer?.blocks ?? [];
    if (q.status !== "Approved") notApproved.push(entry(q.status));
    if (isEmpty(blocks)) { unanswered.push(entry(q.text)); continue; }
    for (const marker of findVerifyMarkers(blocks)) verify.push(entry(marker));
    if (q.answer!.limitStatus.over) over.push(entry(q.answer!.limitStatus.messages.join(", ")));
    for (const s of q.answer!.sourcesUsed) {
      if (s.kind === "pair") {
        const pair = pairs[s.pairId];
        if ((pair?.freshness ?? s.freshness) === "Stale") stale.push(entry(`Uses a stale match: ${s.label}`));
        else if (pair && pair.complianceStatus !== "Approved") stale.push(entry(`Uses a match marked ${pair.complianceStatus}: ${s.label}`));
      } else {
        const fact = factById.get(s.factId);
        const check = fact ? factVerification(fact, days, now) : { verified: false, reason: "Fact was deleted" };
        if (!check.verified) stale.push(entry(`Uses an unverified firm fact: ${s.label} (${check.reason})`));
      }
    }
    for (const detail of figureMismatches(blocks, facts, days, now)) mismatch.push(entry(detail));
  }

  // The letter, summary, contact block, sign-off and appendices reach the client too.
  const surround = (label: string, content: string | Block[]) => { for (const marker of findVerifyMarkers(content)) verify.push({ questionId: null, questionNumber: "", detail: `${label}: ${marker}` }); };
  const { letter, certification } = narrative;
  const contact = settings.exportDefaults;
  surround("Transmittal letter", [letter.addressee, letter.salutation, letter.signerName, letter.signerTitle].join("\n"));
  surround("Transmittal letter", letter.body);
  surround("Executive summary", narrative.executiveSummary);
  surround("Certification", certification.statement);
  surround("Certification", `${certification.name}\n${certification.title}`);
  surround("Contact block", [contact.contactName, contact.contactTitle, contact.contactEmail, contact.contactPhone, contact.address].join("\n"));
  for (const key of options.appendices) if (key !== "attachments") surround(`Appendix, ${APPENDIX_LABELS[key]}`, boilerplate[key] ?? []);
  for (const detail of figureMismatches(narrative.executiveSummary, facts, days, now)) mismatch.push({ questionId: null, questionNumber: "", detail: `Executive summary: ${detail}` });

  const items: ChecklistItem[] = [
    { key: "verify", label: "Unresolved [VERIFY] markers", severity: "blocking", entries: verify },
    { key: "not_approved", label: "Questions not approved", severity: "blocking", entries: notApproved },
    { key: "over_limit", label: "Answers over a stated limit", severity: "blocking", entries: over },
    { key: "stale_sources", label: "Answers that rely on stale matches or unverified facts", severity: "warning", entries: stale },
    { key: "unanswered", label: "Unanswered questions", severity: "warning", entries: unanswered },
    { key: "fact_mismatch", label: "Figures that don't match Canonical Firm Facts", severity: "warning", entries: mismatch },
  ];
  const count = (severity: ChecklistItem["severity"]) => items.filter((i) => i.severity === severity).reduce((n, i) => n + i.entries.length, 0);
  return { items, blockingCount: count("blocking"), warningCount: count("warning"), clientReadyBlocked: count("blocking") > 0 };
}
