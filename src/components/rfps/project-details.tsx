"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api-client";
import { StrategyField, type StrategyOption, type StrategyValue } from "./strategy-field";

type Details = { id: string; title: string; prospect: string; rfpId: string | null; dueDate: string | null; submissionContact: string | null; strategyId: string | null; customStrategy: string | null };

export function ProjectDetailsDialog({ project, strategies, onClose }: { project: Details; strategies: StrategyOption[]; onClose: () => void }) {
  const router = useRouter();
  const [strategy, setStrategy] = useState<StrategyValue>({ strategyId: project.strategyId, customStrategy: project.customStrategy });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "").trim();
    setBusy(true);
    try {
      await api(`/api/rfps/${project.id}`, { method: "PATCH", body: { title: value("title"), prospect: value("prospect"), rfpId: value("rfpId") || null, dueDate: value("dueDate") || null, submissionContact: value("contact") || null, strategyId: strategy.strategyId, customStrategy: strategy.customStrategy?.trim() || null } });
      toast.success("Details saved");
      onClose();
      router.refresh();
    } catch (e) { setError(e instanceof ApiError ? e.message : "The details were not saved. Try again."); setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="RFP details" footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" form="rfp-details" variant="primary" busy={busy}>Save details</Button></>}>
      <form id="rfp-details" onSubmit={save} className="space-y-4">
        <Field label="RFP title"><Input name="title" defaultValue={project.title} required maxLength={300} /></Field>
        <Field label="Prospect or consultant"><Input name="prospect" defaultValue={project.prospect} maxLength={200} /></Field>
        <StrategyField strategies={strategies} value={strategy} onChange={setStrategy} emptyLabel="Not set" />
        <div className="grid grid-cols-2 gap-4">
          <Field label="RFP ID"><Input name="rfpId" defaultValue={project.rfpId ?? ""} maxLength={100} /></Field>
          <Field label="Due date"><Input name="dueDate" type="date" defaultValue={project.dueDate ?? ""} /></Field>
        </div>
        <Field label="Submission contact"><Input name="contact" defaultValue={project.submissionContact ?? ""} maxLength={300} /></Field>
        {error && <Notice tone="danger">{error}</Notice>}
      </form>
    </Dialog>
  );
}
