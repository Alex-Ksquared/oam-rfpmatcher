"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Notice, PageHeader, Panel, Progress } from "@/components/ui";
import { useJob } from "@/components/use-job";
import { api, ApiError } from "@/lib/api-client";

export function ExtractionPending({ projectId, title, jobId: initial, failed, error }: { projectId: string; title: string; jobId: string | null; failed: boolean; error: string | null }) {
  const router = useRouter();
  const [jobId, setJobId] = useState(failed ? null : initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(failed ? (error ?? "The document could not be read.") : null);
  const job = useJob(jobId, (done) => (done.status === "failed" ? setProblem(done.error ?? "The document could not be read.") : router.refresh()));
  // The page can open a moment before the job is queued.
  useEffect(() => { if (jobId || problem) return; const timer = setInterval(() => router.refresh(), 2_000); return () => clearInterval(timer); }, [jobId, problem, router]);
  useEffect(() => { if (initial && !failed) setJobId(initial); }, [initial, failed]);

  async function retry() {
    setBusy(true);
    try {
      const { jobId: next } = await api<{ jobId: string }>(`/api/rfps/${projectId}`, { body: { action: "extract" } });
      setProblem(null);
      setJobId(next);
    } catch (e) { setProblem(e instanceof ApiError ? e.message : "The retry could not start. Try again."); } finally { setBusy(false); }
  }
  return (
    <>
      <PageHeader back={<Link href="/rfps" className="hover:underline">RFPs</Link>} title={title} />
      <Panel className="p-6">
        {problem ? (
          <div className="space-y-4">
            <Notice tone="danger" title="The questions could not be read">{problem}</Notice>
            <div className="flex gap-2"><Button variant="primary" onClick={retry} busy={busy}>Try again</Button><Button asChild><Link href="/rfps/new">Upload a different file</Link></Button></div>
          </div>
        ) : (
          <div aria-live="polite">
            <p className="font-medium">{job?.message ?? "Reading the document"}</p>
            <p className="mb-4 mt-1 text-sm text-ink-2">Finding sections, question numbers, sub-questions and length limits. You can leave this page; the work continues.</p>
            <Progress value={job?.progress ?? 0.03} label="Reading the document" />
          </div>
        )}
      </Panel>
    </>
  );
}
