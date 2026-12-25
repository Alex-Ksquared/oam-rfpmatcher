"use client";
import { CircleAlert, CircleCheck, FileText, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileDrop } from "@/components/ingest/file-drop";
import { Button, Field, Input, Panel, Progress, Select, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/ui";
import { api, type JobView } from "@/lib/api-client";
import { DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES } from "@/lib/types";

type Meta = { title: string; prospect: string; strategyId: string; asOfDate: string; docType: string };
type Item = { key: string; file: File | null; text?: string; meta: Meta; state: "ready" | "reading" | "done" | "failed"; progress: number; message: string; documentId?: string };
const EMPTY: Meta = { title: "", prospect: "", strategyId: "", asOfDate: "", docType: "" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function BankUpload({ strategies, maxUploadMb }: { strategies: { id: string; name: string }[]; maxUploadMb: number }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const patch = (key: string, values: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...values } : i)));
  const add = (entries: Pick<Item, "file" | "text">[]) => setItems((list) => [...list, ...entries.map((e) => {
    const large = e.file && e.file.size > maxUploadMb * 1024 * 1024;
    return { ...e, key: crypto.randomUUID(), meta: EMPTY, state: large ? "failed" as const : "ready" as const, progress: 0, message: large ? `Larger than the ${maxUploadMb} MB limit` : "" };
  })]);

  async function read(item: Item, batch: string): Promise<boolean> {
    try {
      patch(item.key, { state: "reading", message: "Uploading", progress: 0.02 });
      let documentId = item.documentId;
      if (!documentId) {
        const form = new FormData();
        form.set("kind", "bank"); form.set("batchId", batch);
        if (item.file) form.set("file", item.file); else form.set("text", item.text ?? "");
        for (const [k, v] of Object.entries(item.meta)) if (v) form.set(k, v);
        documentId = (await api<{ document: { id: string } }>("/api/uploads", { body: form })).document.id;
        patch(item.key, { documentId });
      }
      const { jobId } = await api<{ jobId: string }>(`/api/ingest/${documentId}`, { method: "POST" });
      for (let delay = 500; ; delay = Math.min(2500, delay * 1.3)) {
        await wait(delay);
        const job = await api<JobView>(`/api/jobs/${jobId}`);
        if (job.status === "succeeded") { patch(item.key, { state: "done", progress: 1, message: job.message ?? "Read" }); return true; }
        if (job.status === "failed") throw new Error(job.error ?? "This document could not be read.");
        patch(item.key, { progress: Math.max(0.05, job.progress), message: job.message ?? "Waiting to start" });
      }
    } catch (error) { patch(item.key, { state: "failed", message: (error as Error).message }); return false; }
  }
  async function start() {
    setBusy(true);
    const batch = batchId ?? crypto.randomUUID();
    setBatchId(batch);
    const queue = items.filter((i) => i.state === "ready" || (i.state === "failed" && !(i.file && i.file.size > maxUploadMb * 1024 * 1024)));
    const results = await Promise.all(queue.map((i) => read(i, batch)));
    setBusy(false);
    if (results.length && results.every(Boolean) && !items.some((i) => i.state === "failed" && !queue.includes(i))) router.push(`/bank/staging/${batch}`);
  }
  const done = items.filter((i) => i.state === "done").length;
  const waiting = items.filter((i) => i.state === "ready").length;
  const failed = items.some((i) => i.state === "failed");

  return (
    <div className="space-y-6">
      <Tabs defaultValue="files">
        <TabsList className="mb-4"><TabsTrigger value="files">Upload files</TabsTrigger><TabsTrigger value="text">Paste text</TabsTrigger></TabsList>
        <TabsContent value="files"><FileDrop multiple maxUploadMb={maxUploadMb} disabled={busy} onFiles={(files) => add(files.map((file) => ({ file })))} /></TabsContent>
        <TabsContent value="text">
          <Field label="Questions and answers" hint="Keep the question numbers. Separate paragraphs with a blank line."><Textarea className="min-h-56 font-serif" value={text} onChange={(e) => setText(e.target.value)} placeholder={"1. Describe your sell discipline.\n\nWe sell when…"} /></Field>
          <Button className="mt-3" disabled={!text.trim() || busy} onClick={() => { add([{ file: null, text }]); setText(""); }}>Add this text</Button>
        </TabsContent>
      </Tabs>

      {items.length > 0 && (
        <section aria-label="Documents to read">
          <p className="mb-2 max-w-[75ch] text-sm text-ink-2">Leave a detail blank to have it read from the cover page. You can correct everything on the next screen.</p>
          <Panel className="divide-y divide-line">
            {items.map((item) => (
              <div key={item.key} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  {item.state === "done" ? <CircleCheck className="size-5 shrink-0 text-strong" aria-hidden /> : item.state === "failed" ? <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden /> : <FileText className="size-5 shrink-0 text-ink-3" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.file?.name ?? "Pasted text"}</p>
                    <p className={item.state === "failed" ? "text-sm text-danger" : "text-sm text-ink-2"} role="status">{item.message || (item.file ? `${Math.max(1, Math.round(item.file.size / 1024)).toLocaleString("en-US")} KB` : `${item.text!.length.toLocaleString("en-US")} characters`)}</p>
                  </div>
                  {(item.state === "ready" || item.state === "failed") && !busy && <Button variant="ghost" size="icon" aria-label={`Remove ${item.file?.name ?? "pasted text"}`} onClick={() => setItems((l) => l.filter((i) => i.key !== item.key))}><X /></Button>}
                </div>
                {item.state === "reading" && <Progress className="mt-2.5" value={item.progress} label={`Reading ${item.file?.name ?? "pasted text"}`} />}
                {item.state === "ready" && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <Field label="Title"><Input value={item.meta.title} onChange={(e) => patch(item.key, { meta: { ...item.meta, title: e.target.value } })} /></Field>
                    <Field label="Prospect"><Input value={item.meta.prospect} onChange={(e) => patch(item.key, { meta: { ...item.meta, prospect: e.target.value } })} /></Field>
                    <Field label="Strategy"><Select value={item.meta.strategyId} onChange={(e) => patch(item.key, { meta: { ...item.meta, strategyId: e.target.value } })}><option value="">From cover page</option>{strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
                    <Field label="Figures as of"><Input type="date" value={item.meta.asOfDate} onChange={(e) => patch(item.key, { meta: { ...item.meta, asOfDate: e.target.value } })} /></Field>
                    <Field label="Type"><Select value={item.meta.docType} onChange={(e) => patch(item.key, { meta: { ...item.meta, docType: e.target.value } })}><option value="">From cover page</option>{DOCUMENT_TYPES.map((d) => <option key={d} value={d}>{DOCUMENT_TYPE_LABELS[d]}</option>)}</Select></Field>
                  </div>
                )}
              </div>
            ))}
          </Panel>
          <div className="mt-4 flex justify-end gap-2">
            {done > 0 && !busy && batchId && <Button asChild variant={waiting ? "secondary" : "primary"}><Link href={`/bank/staging/${batchId}`}>Review {done} {done === 1 ? "document" : "documents"}</Link></Button>}
            {(waiting > 0 || failed || busy) && <Button variant={waiting || busy || !done ? "primary" : "secondary"} busy={busy} onClick={start}>{waiting || busy ? `Read ${items.length === 1 ? "document" : "documents"}` : "Try again"}</Button>}
          </div>
        </section>
      )}
    </div>
  );
}
