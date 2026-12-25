"use client";
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, FileText, FileType2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader, Panel, Badge, Button, Checkbox, Dialog, Field, Notice, Progress, Table, Tabs, TabsContent, TabsList, TabsTrigger, Td, Textarea, Th } from "@/components/ui";
import { QuestionNumber } from "@/components/domain";
import { useJob } from "@/components/use-job";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { APPENDICES, APPENDIX_LABELS, type AppendixKey, type Checklist, type ChecklistItem, type ExportFormat, type ExportMode, type ExportNarrative } from "@/lib/types";
import type { ExportView as ExportRow } from "@/server/export/service";
import { NarrativeForm } from "./narrative-form";
import { TemplateForm } from "./template-form";

const FORMATS: { key: ExportFormat; label: string; hint: string; icon: typeof FileText }[] = [
  { key: "docx", label: "Word", hint: "Editable response document", icon: FileText },
  { key: "pdf", label: "PDF", hint: "Branded, with bookmarks", icon: FileType2 },
  { key: "xlsx", label: "Excel", hint: "Response sheet by question", icon: FileSpreadsheet },
];
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : "The request failed. Try again.");
const size = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);

export function ExportView({ project, sections, initialNarrative, initialChecklist, initialExports, defaultAppendices, can }: {
  project: { id: string; title: string; prospect: string; strategy: string }; /** Section of each question, because numbering often restarts. */ sections: Record<string, string>; initialNarrative: ExportNarrative; initialChecklist: Checklist; initialExports: ExportRow[]; defaultAppendices: AppendixKey[];
  can: { edit: boolean; create: boolean; override: boolean };
}) {
  const [checklist, setChecklist] = useState(initialChecklist);
  const [exports, setExports] = useState(initialExports);
  const [appendices, setAppendices] = useState(defaultAppendices);
  const [mode, setMode] = useState<ExportMode>(initialChecklist.clientReadyBlocked ? "internal" : "client");
  const [formats, setFormats] = useState<ExportFormat[]>(["docx"]);
  const [jobs, setJobs] = useState<{ id: string; format: ExportFormat }[]>([]);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/api/rfps/${project.id}`;

  const refreshChecklist = useCallback(async (keys: AppendixKey[]) => {
    try { setChecklist(await api<Checklist>(`${base}/checklist?appendices=${keys.join(",")}`)); } catch (e) { toast.error(errorText(e)); }
  }, [base]);
  const refreshExports = useCallback(async () => { try { setExports((await api<{ exports: ExportRow[] }>(`${base}/exports`)).exports); } catch { /* the list refreshes on the next export */ } }, [base]);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } void refreshChecklist(appendices); }, [appendices, refreshChecklist]);

  const create = async (overrideReason?: string) => {
    setBusy(true);
    try {
      const started = await Promise.all(formats.map(async (format) => ({ id: (await api<{ jobId: string }>(`${base}/export`, { body: { format, mode, appendices, overrideReason } })).jobId, format })));
      setJobs((j) => [...started, ...j]);
      setOverrideOpen(false);
      setReason("");
    } catch (e) {
      toast.error(errorText(e));
      if (e instanceof ApiError && e.code === "blocked") setChecklist((e.details as { checklist: Checklist }).checklist);
    } finally { setBusy(false); }
  };
  const blocked = mode === "client" && checklist.clientReadyBlocked;

  return (
    <>
      <PageHeader title="Export the response" back={<Link href={`/rfps/${project.id}`} className="hover:underline">{project.title}</Link>} description={`Prepared for ${project.prospect || "the prospect"}, ${project.strategy}. Word, PDF and Excel are built from the same content, so they always agree.`} />
      <Tabs defaultValue="export" onValueChange={(v) => { if (v === "export") void refreshChecklist(appendices); }}>
        <TabsList><TabsTrigger value="export">Checklist and files</TabsTrigger><TabsTrigger value="narrative">Letter, summary and sign-off</TabsTrigger><TabsTrigger value="template">Prospect&rsquo;s own workbook</TabsTrigger></TabsList>
        <TabsContent value="export" className="grid items-start gap-6 pt-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <ChecklistPanel checklist={checklist} projectId={project.id} sections={sections} />
          <Panel className="p-4 lg:sticky lg:top-0">
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold">Version</legend>
              {([["client", "Client-ready", "No scores, sources, notes or highlights"], ["internal", "Internal review", "Adds status, match scores, sources and highlighted markers"]] as const).map(([key, label, hint]) => (
                <label key={key} className="flex cursor-pointer gap-2.5 py-1.5 text-sm"><input type="radio" name="mode" className="mt-1 accent-navy" checked={mode === key} onChange={() => setMode(key)} /><span><span className="font-medium">{label}</span><span className="block text-xs text-ink-2">{hint}</span></span></label>
              ))}
            </fieldset>
            <fieldset className="mt-4">
              <legend className="mb-1.5 text-sm font-semibold">Files</legend>
              {FORMATS.map(({ key, label, hint, icon: Icon }) => (
                <label key={key} className="flex cursor-pointer items-center gap-2.5 py-1.5 text-sm"><Checkbox checked={formats.includes(key)} onChange={(e) => setFormats((f) => (e.target.checked ? [...f, key] : f.filter((x) => x !== key)))} /><Icon className="size-4 text-ink-3" aria-hidden /><span className="font-medium">{label}</span><span className="text-xs text-ink-2">{hint}</span></label>
              ))}
            </fieldset>
            <fieldset className="mt-4">
              <legend className="mb-1.5 text-sm font-semibold">Appendices in Word and PDF</legend>
              {APPENDICES.map((key) => <label key={key} className="flex cursor-pointer items-center gap-2.5 py-1 text-sm"><Checkbox checked={appendices.includes(key)} onChange={(e) => setAppendices((a) => APPENDICES.filter((x) => (x === key ? e.target.checked : a.includes(x))))} />{APPENDIX_LABELS[key]}</label>)}
            </fieldset>
            <div className="mt-5 space-y-2">
              {blocked && !can.override && <p className="text-sm text-danger">Resolve the {checklist.blockingCount} blocking {checklist.blockingCount === 1 ? "item" : "items"}, or ask Compliance to override.</p>}
              {blocked && can.override
                ? <Button variant="danger" className="w-full" disabled={!formats.length} onClick={() => setOverrideOpen(true)}>Override and create</Button>
                : <Button variant="primary" className="w-full" busy={busy} disabled={blocked || !formats.length || !can.create} onClick={() => void create()}>Create {formats.length > 1 ? `${formats.length} files` : "file"}</Button>}
              {jobs.map((j) => <JobRow key={j.id} jobId={j.id} format={j.format} onDone={refreshExports} onClose={() => setJobs((all) => all.filter((x) => x.id !== j.id))} />)}
            </div>
          </Panel>
          <section className="lg:col-span-2">
            <h2 className="mb-2 font-semibold">Recent exports</h2>
            <Panel className="overflow-x-auto">
              {exports.length === 0 ? <p className="px-4 py-6 text-sm text-ink-2">Files you create are listed here.</p> : (
                <Table>
                  <thead><tr><Th>File</Th><Th>Version</Th><Th>Created</Th><Th className="text-right">Size</Th><Th><span className="sr-only">Download</span></Th></tr></thead>
                  <tbody>{exports.map((e) => (
                    <tr key={e.id}>
                      <Td className="break-all font-medium">{e.filename}{e.overrideReason && <span className="mt-0.5 block text-xs font-normal text-danger">Checklist overridden: {e.overrideReason}</span>}</Td>
                      <Td><Badge tone={e.mode === "client" ? "strong" : "partial"}>{e.mode === "client" ? "Client-ready" : "Internal"}</Badge></Td>
                      <Td className="whitespace-nowrap text-ink-2">{new Date(e.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}<span className="block text-xs">{e.createdBy}</span></Td>
                      <Td className="tabular whitespace-nowrap text-right">{size(e.byteSize)}</Td>
                      <Td className="text-right"><Button size="sm" asChild><a href={`/api/exports/${e.id}/file`} download><Download className="size-4" />Download</a></Button></Td>
                    </tr>
                  ))}</tbody>
                </Table>
              )}
            </Panel>
          </section>
        </TabsContent>
        <TabsContent value="narrative" className="pt-5"><NarrativeForm projectId={project.id} initial={initialNarrative} canEdit={can.edit} /></TabsContent>
        <TabsContent value="template" className="pt-5"><TemplateForm projectId={project.id} checklist={checklist} canOverride={can.override} onDone={refreshExports} /></TabsContent>
      </Tabs>
      <Dialog open={overrideOpen} onOpenChange={setOverrideOpen} title="Override the compliance checklist" description={`This client-ready export has ${checklist.blockingCount} unresolved ${checklist.blockingCount === 1 ? "item" : "items"}. Your name, the reason and the checklist are logged.`}
        footer={<><Button onClick={() => setOverrideOpen(false)}>Cancel</Button><Button variant="danger" busy={busy} disabled={!reason.trim()} onClick={() => void create(reason)}>Override and create</Button></>}>
        <Field label="Reason" hint="Unresolved [VERIFY] markers will appear as plain text in the client's copy."><Textarea value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} /></Field>
      </Dialog>
    </>
  );
}

function JobRow({ jobId, format, onDone, onClose }: { jobId: string; format: ExportFormat; onDone: () => void; onClose: () => void }) {
  const job = useJob(jobId, (j) => { if (j.status === "succeeded") onDone(); });
  const label = FORMATS.find((f) => f.key === format)!.label;
  if (job?.status === "failed") return <Notice tone="danger" title={`${label} file failed`}><p>{job.error}</p><Button variant="link" size="inline" onClick={onClose}>Dismiss</Button></Notice>;
  if (job?.status === "succeeded") return (
    <div className="flex items-center gap-2 rounded-md bg-strong-soft px-3 py-2 text-sm"><CircleCheck className="size-4 text-strong" aria-hidden /><span className="flex-1">{label} file ready</span><a className="font-medium text-focus hover:underline" href={`/api/exports/${String(job.result?.exportId)}/file`} download>Download</a></div>
  );
  return <div className="rounded-md bg-canvas px-3 py-2 text-sm" role="status"><p className="mb-1.5">{job?.message ?? `Starting the ${label} file`}</p><Progress value={job?.progress ?? 0} label={`${label} export progress`} /></div>;
}

function ChecklistPanel({ checklist, projectId, sections }: { checklist: Checklist; projectId: string; sections: Record<string, string> }) {
  return (
    <section aria-label="Compliance checklist">
      {checklist.clientReadyBlocked
        ? <Notice tone="danger" title={`${checklist.blockingCount} ${checklist.blockingCount === 1 ? "item blocks" : "items block"} a client-ready export`}>Internal review files can be created at any time.</Notice>
        : <Notice tone="strong" title="Ready for the client">{checklist.warningCount ? `Nothing blocks this export. ${checklist.warningCount} ${checklist.warningCount === 1 ? "warning is" : "warnings are"} worth a look first.` : "Every check has passed."}</Notice>}
      <Panel className="mt-3 divide-y divide-line">{checklist.items.map((item) => <ChecklistRow key={item.key} item={item} projectId={projectId} sections={sections} />)}</Panel>
    </section>
  );
}
function ChecklistRow({ item, projectId, sections }: { item: ChecklistItem; projectId: string; sections: Record<string, string> }) {
  const n = item.entries.length;
  const [all, setAll] = useState(false);
  if (!n) return <div className="flex items-center gap-2.5 px-4 py-2.5 text-sm"><CircleCheck className="size-4 text-strong" aria-label="Passed" />{item.label}</div>;
  const shown = all ? item.entries : item.entries.slice(0, 40);
  const sectionOf = (e: ChecklistItem["entries"][number]) => (e.questionId ? sections[e.questionId] || "Questions" : "Letter, contact details and other pages");
  const blocking = item.severity === "blocking";
  const Icon = blocking ? CircleAlert : TriangleAlert;
  return (
    <details className="group">
      <summary className="flex cursor-pointer items-center gap-2.5 px-4 py-2.5 text-sm hover:bg-canvas">
        <Icon className={cn("size-4 shrink-0", blocking ? "text-danger" : "text-partial")} aria-hidden /><span className="flex-1 font-medium">{item.label}</span><Badge tone={blocking ? "danger" : "partial"}>{n} {blocking ? "blocking" : n === 1 ? "warning" : "warnings"}</Badge>
      </summary>
      <ul className="border-t border-line bg-canvas/60 px-4 py-2 text-sm">
        {shown.map((e, i) => (
          <li key={i}>
            {sectionOf(e) !== (i ? sectionOf(shown[i - 1]!) : null) && <p className="pb-0.5 pt-2 text-xs font-semibold">{sectionOf(e)}</p>}
            <div className="flex gap-3 py-1">
            {e.questionId ? <Link href={`/rfps/${projectId}?q=${e.questionId}`} className="w-16 shrink-0 text-focus hover:underline"><QuestionNumber className="text-focus">{e.questionNumber || "Open"}</QuestionNumber></Link> : null}
            <span className="line-clamp-2 min-w-0 text-ink-2">{e.detail}</span>
            </div>
          </li>
        ))}
      </ul>
      {n > 40 && !all && <Button variant="link" className="mx-4 mb-2" size="inline" onClick={() => setAll(true)}>Show all {n}</Button>}
    </details>
  );
}
