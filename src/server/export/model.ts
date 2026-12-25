import { isEmpty, p } from "@/lib/blocks";
import { describeLimits } from "@/lib/limits";
import { bandFor } from "@/lib/score";
import { squash } from "@/lib/text";
import { APPENDIX_LABELS, type AppendixKey, type Block, type Brand, type ExportMode, type MatchBand, type QuestionStatus } from "@/lib/types";
import { findVerifyMarkers, formatDate } from "@/lib/verify";
import type { LoadedQuestion, ProjectBundle } from "./load";

export const FIRM = "Oberweis Asset Management";

export type ExportQuestion = {
  id: string; number: string; text: string;
  /** Only sub-questions that are not already part of `text`. */
  subQuestions: string[];
  sectionPath: string[];
  limits: string;
  answer: Block[];
  answered: boolean;
  wordCount: number;
  wantsAttachment: boolean;
};
export type InternalMatch = { scorePct: number; band: MatchBand; source: string; vintage: string; preliminary: boolean };
export type InternalReview = {
  status: QuestionStatus; assignee: string; matches: InternalMatch[]; noStrongMatch: boolean; verifyMarkers: string[]; overLimit: string;
  notes: string; openComments: number; editedBy: string; editedAt: Date | null;
};
export type InternalStats = { approved: number; drafted: number; needsSme: number; unreviewed: number; openVerify: number; overLimit: number };

type Section<Q> = { id: string; title: string; groups: { id: string; heading: string | null; questions: Q[] }[] };
type Base<Q> = {
  brand: Brand;
  options: { sectionPageBreaks: boolean; marginInches: 1 | 0.8 };
  cover: {
    title: string; rfpId: string | null; preparedFor: string; strategy: string; submittedBy: string; date: string; dateLong: string; confidentiality: string;
    contact: { name: string; title: string; email: string; phone: string; address: string };
  };
  letter: { date: string; addressee: string[]; salutation: string; body: Block[]; signerName: string; signerTitle: string };
  executiveSummary: Block[] | null;
  sections: Section<Q>[];
  appendices: { id: string; key: AppendixKey; label: string; title: string; blocks: Block[] }[];
  certification: { statement: Block[]; name: string; title: string };
  stats: { total: number; answered: number };
};
/** Has no fields at all for scores, sources, assignees or notes, so a renderer cannot leak them. */
export type ClientModel = Base<ExportQuestion> & { mode: "client" };
export type InternalModel = Base<ExportQuestion & { internal: InternalReview }> & { mode: "internal"; internalStats: InternalStats };
export type ExportModel = ClientModel | InternalModel;
export const internalOf = (q: ExportQuestion): InternalReview | null => (q as { internal?: InternalReview }).internal ?? null;
export const questionsOf = (model: ExportModel): ExportQuestion[] => model.sections.flatMap((s) => s.groups.flatMap((g) => g.questions as ExportQuestion[]));

export function buildExportModel(bundle: ProjectBundle, options: { mode: ExportMode; appendices: AppendixKey[]; date: string }): ExportModel {
  const { project, narrative, settings, boilerplate } = bundle;
  const internal = options.mode === "internal";
  const contact = settings.exportDefaults;
  const dateLong = formatDate(options.date, "long");
  const questions = bundle.questions.map((q) => (internal ? { ...toQuestion(q), internal: toReview(q) } : toQuestion(q)));
  if (internal) for (const q of questions) if (!q.answered) q.answer = [p("[Response pending]")];

  const attachments = questions.filter((q) => q.wantsAttachment);
  const appendices = options.appendices
    .map((key) => ({ key, title: APPENDIX_LABELS[key], blocks: key === "attachments" ? attachmentList(attachments) : (boilerplate[key] ?? []) }))
    .filter((a) => !isEmpty(a.blocks))
    .map((a, i) => ({ ...a, id: `appendix-${i + 1}`, label: `Appendix ${String.fromCharCode(65 + i)}` }));

  const base: Base<ExportQuestion> = {
    brand: settings.brand,
    options: { sectionPageBreaks: contact.sectionPageBreaks, marginInches: contact.pageMarginInches },
    cover: {
      title: project.title, rfpId: project.rfpId, preparedFor: project.prospect, strategy: project.strategy, submittedBy: FIRM, date: options.date, dateLong,
      confidentiality: `Confidential — Prepared solely for ${project.prospect || "the recipient"}. Not for distribution.`,
      contact: { name: contact.contactName, title: contact.contactTitle, email: contact.contactEmail, phone: contact.contactPhone, address: contact.address },
    },
    letter: { ...narrative.letter, date: dateLong, addressee: narrative.letter.addressee.split("\n").filter((l) => l.trim()) },
    executiveSummary: isEmpty(narrative.executiveSummary) ? null : narrative.executiveSummary,
    sections: groupSections(questions),
    appendices,
    certification: narrative.certification,
    stats: { total: questions.length, answered: questions.filter((q) => q.answered).length },
  };
  if (!internal) return { ...base, mode: "client" };
  const by = (s: QuestionStatus) => bundle.questions.filter((q) => q.status === s).length;
  return {
    ...(base as Omit<InternalModel, "mode" | "internalStats">), mode: "internal",
    internalStats: {
      approved: by("Approved"), drafted: by("Drafted"), needsSme: by("Needs SME"), unreviewed: by("Unreviewed"),
      openVerify: bundle.questions.reduce((n, q) => n + (q.answer ? findVerifyMarkers(q.answer.blocks).length : 0), 0),
      overLimit: bundle.questions.filter((q) => q.answer?.limitStatus.over).length,
    },
  };
}

function toQuestion(q: LoadedQuestion): ExportQuestion {
  const inText = squash(q.text);
  const blocks = q.answer?.blocks ?? [];
  const answered = !isEmpty(blocks);
  return {
    id: q.id, number: q.number, text: q.text, sectionPath: q.sectionPath,
    subQuestions: q.subQuestions.filter((s) => !inText.includes(squash(s.text))).map((s) => `${s.label} ${s.text}`.trim()),
    limits: describeLimits(q.limits), answer: answered ? blocks : [], answered, wordCount: answered ? q.answer!.limitStatus.words : 0,
    wantsAttachment: q.responseType === "attachment",
  };
}
function toReview(q: LoadedQuestion): InternalReview {
  return {
    status: q.status, assignee: q.assignee ?? "", noStrongMatch: q.noStrongMatch,
    matches: q.matches.slice(0, 3).map((m) => ({ scorePct: m.scorePct, band: bandFor(m.scorePct), source: m.sourceTitle, vintage: formatDate(m.asOfDate), preliminary: m.preliminary })),
    verifyMarkers: q.answer ? findVerifyMarkers(q.answer.blocks) : [], overLimit: q.answer?.limitStatus.messages.join(", ") ?? "",
    notes: q.answer?.reviewerNotes ?? "", openComments: q.openComments, editedBy: q.answer?.updatedBy ?? (q.answer ? "Claude" : ""), editedAt: q.answer?.updatedAt ?? null,
  };
}

/** Consecutive grouping only: questions are never reordered, even if a section heading repeats. */
function groupSections<Q extends ExportQuestion>(questions: Q[]): Section<Q>[] {
  const sections: Section<Q>[] = [];
  for (const q of questions) {
    const title = q.sectionPath[0] ?? "Responses";
    const heading = q.sectionPath.slice(1).join(" / ") || null;
    let section = sections.at(-1);
    if (!section || section.title !== title) sections.push((section = { id: `section-${sections.length + 1}`, title, groups: [] }));
    const group = section.groups.at(-1);
    if (group && group.heading === heading) group.questions.push(q);
    else section.groups.push({ id: `${section.id}-${section.groups.length + 1}`, heading, questions: [q] });
  }
  return sections;
}
function attachmentList(questions: ExportQuestion[]): Block[] {
  if (!questions.length) return [];
  return [
    p("The following items are provided as separate attachments."),
    { type: "table", header: true, rows: [["Question", "Section", "Requested item"], ...questions.map((q) => [q.number, q.sectionPath[0] ?? "", q.text])] },
  ];
}
