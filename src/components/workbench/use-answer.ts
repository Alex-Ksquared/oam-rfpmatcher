"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api-client";
import type { Block, QuestionStatus } from "@/lib/types";

export type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
const AUTOSAVE_MS = 1_200;

/**
 * Holds the text of one answer and saves it in the background. Saves never overlap, and each carries the version it was
 * based on, so another person's edit is reported instead of overwritten.
 */
export function useAnswer(options: { url: string; blocks: Block[]; version: number; onSaved: (r: { version: number; status: QuestionStatus }) => void }) {
  const { url } = options;
  const [blocks, setBlocks] = useState(options.blocks);
  const [state, setState] = useState<SaveState>("saved");
  const [theirVersion, setTheirVersion] = useState<number | null>(null);
  const current = useRef({ blocks: options.blocks, version: options.version, revision: 0, savedRevision: 0 });
  const inFlight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const blocked = useRef(false);
  const onSaved = useRef(options.onSaved);
  useEffect(() => { onSaved.current = options.onSaved; });

  const flush = useCallback(async (coalesce = true): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inFlight.current) await inFlight.current;
    const c = current.current;
    if (blocked.current) return false;
    if (c.revision === c.savedRevision) return true;
    const revision = c.revision;
    setState("saving");
    const save = (async () => {
      try {
        const saved = await api<{ version: number; status: QuestionStatus }>(url, { method: "PATCH", body: { blocks: c.blocks, expectedVersion: c.version, coalesce } });
        c.version = saved.version;
        c.savedRevision = revision;
        setState(c.revision === revision ? "saved" : "dirty");
        onSaved.current(saved);
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.code === "conflict") {
          blocked.current = true;
          setTheirVersion((error.details as { version: number }).version);
          setState("conflict");
        } else {
          setState("error");
          toast.error(error instanceof ApiError ? error.message : "Your changes aren't saved. Check your connection, then keep typing or press Save.");
        }
        return false;
      }
    })();
    inFlight.current = save;
    const ok = await save;
    inFlight.current = null;
    return ok;
  }, [url]);

  const edit = useCallback((next: Block[]) => {
    current.current.blocks = next;
    current.current.revision++;
    setBlocks(next);
    if (blocked.current) return;
    setState("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush]);

  /** Takes over content saved elsewhere: a new draft, a restored version, or the other person's text. */
  const replace = useCallback((next: Block[], version: number) => {
    clearTimeout(timer.current);
    const c = current.current;
    Object.assign(c, { blocks: next, version, revision: c.revision + 1, savedRevision: c.revision + 1 });
    blocked.current = false;
    setTheirVersion(null);
    setBlocks(next);
    setState("saved");
  }, []);

  /** Resolves a conflict by saving this text on top of the other person's, which stays in version history. */
  const keepMine = useCallback(async () => {
    if (theirVersion === null) return false;
    current.current.version = theirVersion;
    blocked.current = false;
    setTheirVersion(null);
    return flush(false);
  }, [flush, theirVersion]);

  // Leaving the question or the page saves what is pending.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (current.current.revision !== current.current.savedRevision) { void flush(); e.preventDefault(); } };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); void flush(); };
  }, [flush]);

  return { blocks, state, theirVersion, edit, flush, replace, keepMine, version: () => current.current.version };
}
