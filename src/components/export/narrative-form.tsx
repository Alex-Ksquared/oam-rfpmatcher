"use client";
import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AnswerEditor } from "@/components/editor/answer-editor";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api-client";
import type { Block, ExportNarrative } from "@/lib/types";

const text = (e: unknown) => (e instanceof ApiError ? e.message : "The request failed. Try again.");

export function NarrativeForm({ projectId, initial, canEdit }: { projectId: string; initial: ExportNarrative; canEdit: boolean }) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const dirty = value !== saved;
  const url = `/api/rfps/${projectId}/narrative`;
  const letter = (patch: Partial<ExportNarrative["letter"]>) => setValue((v) => ({ ...v, letter: { ...v.letter, ...patch } }));
  const cert = (patch: Partial<ExportNarrative["certification"]>) => setValue((v) => ({ ...v, certification: { ...v.certification, ...patch } }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <form className="max-w-3xl space-y-9 pb-4" onSubmit={async (e) => {
      e.preventDefault();
      setSaving(true);
      try { await api(url, { method: "PATCH", body: value }); setSaved(value); toast.success("Saved"); } catch (error) { toast.error(text(error)); } finally { setSaving(false); }
    }}>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Transmittal letter</h2>
        <Field label="Addressee"><Textarea className="min-h-16" value={value.letter.addressee} disabled={!canEdit} onChange={(e) => letter({ addressee: e.target.value })} /></Field>
        <Field label="Salutation"><Input value={value.letter.salutation} disabled={!canEdit} onChange={(e) => letter({ salutation: e.target.value })} /></Field>
        <div><p className="mb-1 text-sm font-medium">Body</p><AnswerEditor blocks={value.letter.body} readOnly={!canEdit} ariaLabel="Letter body" onChange={(body: Block[]) => letter({ body })} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Signer name"><Input value={value.letter.signerName} disabled={!canEdit} onChange={(e) => letter({ signerName: e.target.value })} /></Field>
          <Field label="Signer title"><Input value={value.letter.signerTitle} disabled={!canEdit} onChange={(e) => letter({ signerTitle: e.target.value })} /></Field>
        </div>
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><h2 className="text-lg font-semibold">Executive summary</h2><p className="text-sm text-ink-2">Keep it to one page. Leave it empty to omit the page.</p></div>
          {canEdit && <Button size="sm" busy={drafting} onClick={async () => {
            setDrafting(true);
            try { const { blocks } = await api<{ blocks: Block[] }>(`${url}/summary`, { method: "POST", body: {} }); setValue((v) => ({ ...v, executiveSummary: blocks })); toast.success("Draft ready. Review it, then save."); } catch (error) { toast.error(text(error)); } finally { setDrafting(false); }
          }}>{!drafting && <Sparkles />}Draft summary</Button>}
        </div>
        <AnswerEditor blocks={value.executiveSummary} readOnly={!canEdit || drafting} ariaLabel="Executive summary" onChange={(executiveSummary) => setValue((v) => ({ ...v, executiveSummary }))} />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Certification</h2>
        <AnswerEditor blocks={value.certification.statement} readOnly={!canEdit} ariaLabel="Certification statement" onChange={(statement) => cert({ statement })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><Input value={value.certification.name} disabled={!canEdit} onChange={(e) => cert({ name: e.target.value })} /></Field>
          <Field label="Title"><Input value={value.certification.title} disabled={!canEdit} onChange={(e) => cert({ title: e.target.value })} /></Field>
        </div>
      </section>
      {canEdit && <div className="sticky bottom-0 -mx-1 flex items-center gap-3 border-t border-line bg-canvas px-1 py-3"><Button type="submit" variant="primary" busy={saving} disabled={!dirty}>Save changes</Button><span className="text-sm text-ink-2">{dirty ? "You have unsaved changes." : "All changes are saved."}</span></div>}
    </form>
  );
}
