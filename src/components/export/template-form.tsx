"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Field, Input, Notice, Select } from "@/components/ui";
import { api, ApiError } from "@/lib/api-client";
import type { Checklist, ExportMode } from "@/lib/types";

type Result = { exportId: string; filename: string; filled: number; unmatched: string[] };

export function TemplateForm({ projectId, checklist, canOverride, onDone }: { projectId: string; checklist: Checklist; canOverride: boolean; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<ExportMode>("internal");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const blocked = mode === "client" && checklist.clientReadyBlocked;
  return (
    <form className="max-w-xl space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!file) return;
      const body = new FormData();
      body.set("file", file);
      body.set("mode", mode);
      if (blocked) body.set("overrideReason", reason);
      setBusy(true);
      setResult(null);
      try { setResult(await api<Result>(`/api/rfps/${projectId}/template`, { method: "POST", body })); onDone(); } catch (error) { toast.error(error instanceof ApiError ? error.message : "The upload failed. Try again."); } finally { setBusy(false); }
    }}>
      <p className="text-sm text-ink-2">If the prospect sent an Excel questionnaire, upload it here. Answers are written into its answer column by matching question text and numbers. The rest of the workbook stays as issued.</p>
      <Field label="Prospect's workbook (.xlsx)"><Input type="file" accept=".xlsx" className="py-1.5" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
      <Field label="Version"><Select value={mode} onChange={(e) => setMode(e.target.value as ExportMode)}><option value="internal">Internal review</option><option value="client">Client-ready</option></Select></Field>
      {blocked && (canOverride
        ? <Field label="Reason for overriding the checklist" hint={`${checklist.blockingCount} blocking items are unresolved. The override is logged.`}><Input value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} /></Field>
        : <p className="text-sm text-danger">Resolve the {checklist.blockingCount} blocking items first, or ask Compliance to override.</p>)}
      <Button type="submit" variant="primary" busy={busy} disabled={!file || (blocked && (!canOverride || !reason.trim()))}>Fill in the workbook</Button>
      {result && <Notice tone={result.unmatched.length ? "partial" : "strong"} title={`${result.filled} ${result.filled === 1 ? "answer" : "answers"} written`}>{result.unmatched.length > 0 && <><p>No matching row was found for these questions:</p><ul className="my-1 list-disc pl-5">{result.unmatched.slice(0, 20).map((u, i) => <li key={i}>{u}</li>)}</ul>{result.unmatched.length > 20 && <p>And {result.unmatched.length - 20} more.</p>}</>}<a className="font-medium text-focus hover:underline" href={`/api/exports/${result.exportId}/file`} download>Download {result.filename}</a></Notice>}
    </form>
  );
}
