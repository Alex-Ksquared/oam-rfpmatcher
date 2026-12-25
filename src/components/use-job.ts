"use client";
import { useEffect, useRef, useState } from "react";
import { api, type JobView } from "@/lib/api-client";

/** Polls a background job until it ends, easing off from 0.7 to 3 seconds. `onDone` runs once, on success or failure. */
export function useJob(jobId: string | null, onDone?: (job: JobView) => void): JobView | null {
  const [job, setJob] = useState<JobView | null>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    if (!jobId) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let delay = 700;
    const tick = async () => {
      try {
        const next = await api<JobView>(`/api/jobs/${jobId}`, { signal: abort.signal });
        if (abort.signal.aborted) return;
        setJob(next);
        if (next.status === "succeeded" || next.status === "failed") return done.current?.(next);
      } catch { if (abort.signal.aborted) return; }
      delay = Math.min(3_000, delay * 1.25);
      timer = setTimeout(tick, delay);
    };
    void tick();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [jobId]);
  return jobId && job?.id === jobId ? job : null;
}
