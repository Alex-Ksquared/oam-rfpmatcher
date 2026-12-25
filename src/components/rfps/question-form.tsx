"use client";
import { Combine, Plus, Scissors, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api-client";
import { CATEGORIES, type Limits } from "@/lib/types";
import type { ReviewQuestion } from "@/server/rfps/review";

type Props = {
  projectId: string; question: ReviewQuestion | null; afterId?: string | null; sectionPath?: string[];
  /** Whether splitting, merging and removing are still allowed. */
  structural: boolean; isLast?: boolean; onDirty?: (dirty: boolean) => void; onDone: (next: "close" | "stay") => void; onCancel: () => void;
};
const LIMITS: [keyof Limits, string][] = [["words", "Word"], ["chars", "Character"], ["sentences", "Sentence"]];

/** Corrects one extracted question, or adds a missed one when `question` is null. */
export function QuestionForm({ projectId, question, afterId = null, sectionPath, structural, isLast, onDirty, onDone, onCancel }: Props) {
  const text = useRef<HTMLTextAreaElement>(null);
  const [form, setForm] = useState({
    number: question?.questionNumber ?? "", text: question?.questionText ?? "", section: (question?.sectionPath ?? sectionPath ?? []).join(" / "), instructions: question?.instructions ?? "", type: question?.responseType ?? "narrative", category: question?.category ?? "Other",
    limits: { ...(question?.limits ?? {}) } as Limits, subs: question?.subQuestions ?? [],
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setChanged(true); onDirty?.(true); };
  const path = `/api/rfps/${projectId}/questions${question ? `/${question.id}` : ""}`;

  async function act(name: string, fn: () => Promise<unknown>, next: "close" | "stay") {
    setBusy(name);
    setError(null);
    try { await fn(); onDone(next); } catch (e) { setError(e instanceof ApiError ? e.message : "The change was not saved. Try again."); } finally { setBusy(null); }
  }
  const sections = form.section.split(" / ").map((s) => s.trim()).filter(Boolean);
  const save = () => act("save", async () => {
    if (!question) { await api(path, { body: { afterId, sectionPath: sections, questionNumber: form.number, questionText: form.text } }); return toast.success("Question added"); }
    await api(path, { method: "PATCH", body: { questionNumber: form.number, questionText: form.text, sectionPath: sections, instructions: form.instructions.trim() || null, responseType: form.type, category: form.category, limits: form.limits, subQuestions: form.subs.filter((s) => s.text.trim()) } });
    toast.success(changed ? "Question saved" : "Marked as checked");
  }, "close");
  const split = () => {
    if (changed) return setError("Save your changes before splitting.");
    return act("split", () => api(path, { body: { action: "split", at: text.current?.selectionStart ?? 0 } }), "stay");
  };

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3">
        <Field label="Number"><Input value={form.number} onChange={(e) => set({ number: e.target.value })} className="font-mono" maxLength={40} /></Field>
        <Field label="Section"><Input value={form.section} onChange={(e) => set({ section: e.target.value })} /></Field>
      </div>
      <Field label="Question" hint={question && structural ? "To split, place the cursor where the second question starts." : undefined}><Textarea ref={text} value={form.text} onChange={(e) => set({ text: e.target.value })} required className="min-h-24" /></Field>
      {question && (
        <>
          {form.subs.length > 0 && <p className="text-sm font-medium">Sub-questions</p>}
          {form.subs.map((s, i) => (
            <div key={i} className="!mt-1.5 flex gap-2">
              <Input aria-label={`Label of sub-question ${i + 1}`} value={s.label} onChange={(e) => set({ subs: form.subs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} className="w-16 font-mono" />
              <Input aria-label={`Text of sub-question ${i + 1}`} value={s.text} onChange={(e) => set({ subs: form.subs.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
              <Button variant="ghost" size="icon" aria-label={`Remove sub-question ${s.label || i + 1}`} onClick={() => set({ subs: form.subs.filter((_, j) => j !== i) })}><X /></Button>
            </div>
          ))}
          <Button variant="link" size="inline" onClick={() => set({ subs: [...form.subs, { label: `(${String.fromCharCode(97 + form.subs.length)})`, text: "" }] })}><Plus aria-hidden />Add a sub-question</Button>
          <Field label="Instructions to the respondent"><Input value={form.instructions} onChange={(e) => set({ instructions: e.target.value })} /></Field>
          <div className="grid grid-cols-3 gap-3">
            {LIMITS.map(([key, label]) => (
              <Field key={key} label={`${label} limit`}><Input type="number" min={1} value={form.limits[key] ?? ""} placeholder="None" onChange={(e) => { const next = { ...form.limits }; if (e.target.value) next[key] = Number(e.target.value); else delete next[key]; set({ limits: next }); }} /></Field>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expected response"><Select value={form.type} onChange={(e) => set({ type: e.target.value as typeof form.type })}><option value="narrative">Narrative</option><option value="yes_no">Yes or no</option><option value="table">Table</option><option value="attachment">Attachment</option></Select></Field>
            <Field label="Category"><Select value={form.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" variant="primary" size="sm" busy={busy === "save"}>{!question ? "Add question" : changed ? "Save changes" : "Mark as checked"}</Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        {question && structural && (
          <span className="ml-auto flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={split} busy={busy === "split"}><Scissors aria-hidden />Split at cursor</Button>
            <Button variant="ghost" size="sm" disabled={isLast} busy={busy === "merge"} onClick={() => act("merge", () => api(path, { body: { action: "merge_next" } }), "stay")}><Combine aria-hidden />Merge with next</Button>
            <Button variant="ghost" size="sm" className="text-danger" busy={busy === "delete"} onClick={() => act("delete", () => api(path, { method: "DELETE" }), "close")}><Trash2 aria-hidden />Remove</Button>
          </span>
        )}
      </div>
    </form>
  );
}
