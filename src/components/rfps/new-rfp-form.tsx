"use client";
import { FileText, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button, Field, Input, Notice, Panel, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { StrategyField, type StrategyOption, type StrategyValue } from "./strategy-field";

export function NewRfpForm({ strategies, maxUploadMb }: { strategies: StrategyOption[]; maxUploadMb: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [strategy, setStrategy] = useState<StrategyValue>({ strategyId: null, customStrategy: null });
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = (f: File | undefined) => {
    if (!f) return;
    if (!/\.(docx|pdf)$/i.test(f.name)) return setError(`${f.name} can't be read. Use a Word (.docx) or PDF file, or paste the text.`);
    if (f.size > maxUploadMb * 1024 * 1024) return setError(`${f.name} is larger than the ${maxUploadMb} MB limit.`);
    setError(null);
    setFile(f);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "").trim();
    if (source === "file" ? !file : !text.trim()) return setError(source === "file" ? "Choose a Word or PDF file." : "Paste the text of the RFP.");
    setBusy(true);
    setError(null);
    try {
      const upload = new FormData();
      upload.set("kind", "new_rfp");
      if (source === "file") upload.set("file", file!);
      else upload.set("text", text);
      if (value("title")) upload.set("title", value("title"));
      const { document } = await api<{ document: { id: string } }>("/api/uploads", { body: upload });
      const { id } = await api<{ id: string }>("/api/rfps", {
        body: { documentId: document.id, title: value("title") || undefined, prospect: value("prospect") || undefined, rfpId: value("rfpId") || null, dueDate: value("dueDate") || null, submissionContact: value("contact") || null, strategyId: strategy.strategyId, customStrategy: strategy.customStrategy || null },
      });
      router.push(`/rfps/${id}/review`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "The upload failed. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <Panel className="p-5">
        <Tabs value={source} onValueChange={(v) => { setSource(v); setError(null); }}>
          <TabsList><TabsTrigger value="file">Upload a file</TabsTrigger><TabsTrigger value="text">Paste text</TabsTrigger></TabsList>
          <TabsContent value="file" className="pt-4">
            {file ? (
              <div className="flex items-center gap-3 rounded-md border border-line-strong px-4 py-3">
                <FileText className="size-5 shrink-0 text-ink-3" aria-hidden />
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{file.name}</p><p className="tabular text-xs text-ink-3">{file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`}</p></div>
                <Button variant="ghost" size="icon" aria-label="Remove file" onClick={() => setFile(null)}><X /></Button>
              </div>
            ) : (
              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files[0]); }}
                className={cn("grid min-h-64 place-items-center rounded-md border border-dashed border-line-strong bg-canvas px-6 py-10 text-center", dragging && "border-focus bg-navy-soft")}
              >
                <div>
                  <Upload className="mx-auto mb-3 size-6 text-ink-3" aria-hidden />
                  <p className="font-medium">Drop the RFP here</p>
                  <p className="mb-4 mt-1 text-sm text-ink-2">Word (.docx) or PDF, up to {maxUploadMb} MB</p>
                  <Button onClick={() => input.current?.click()}>Choose a file</Button>
                </div>
              </div>
            )}
            <input ref={input} type="file" accept=".docx,.pdf" className="sr-only" tabIndex={-1} aria-label="RFP file" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          </TabsContent>
          <TabsContent value="text" className="pt-4">
            <Field label="RFP text" hint="Keep the section headings and question numbers. Tables can be pasted from Word or Excel.">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-72 font-serif" />
            </Field>
          </TabsContent>
        </Tabs>
      </Panel>

      <Panel className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Details</h2>
          <p className="text-sm text-ink-2">Leave anything blank to read it from the cover page. You can correct it on the next screen.</p>
        </div>
        <StrategyField strategies={strategies} value={strategy} onChange={setStrategy} hint="Matches from this strategy are preferred, never required." />
        <Field label="RFP title"><Input name="title" maxLength={300} /></Field>
        <Field label="Prospect or consultant"><Input name="prospect" maxLength={200} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="RFP ID"><Input name="rfpId" maxLength={100} /></Field>
          <Field label="Due date"><Input name="dueDate" type="date" /></Field>
        </div>
        <Field label="Submission contact"><Input name="contact" maxLength={300} /></Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" variant="primary" busy={busy} className="w-full">{busy ? "Uploading" : "Read questions"}</Button>
      </Panel>
    </form>
  );
}
