"use client";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";

/** Drop target and file picker for Word, PDF and text files. */
export function FileDrop({ onFiles, multiple, maxUploadMb, disabled }: { onFiles: (files: File[]) => void; multiple?: boolean; maxUploadMb: number; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => { const files = [...(list ?? [])]; if (files.length && !disabled) onFiles(multiple ? files : files.slice(0, 1)); };
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
      className={cn("flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-line-strong bg-surface px-6 py-10 text-center", over && "border-focus bg-navy-soft")}
    >
      <FileUp className="size-6 text-ink-3" aria-hidden />
      <p className="font-medium">Drop {multiple ? "files" : "a file"} here</p>
      <p className="text-sm text-ink-2">Word (.docx) or PDF, up to {maxUploadMb} MB{multiple && " each"}</p>
      <Button className="mt-1" disabled={disabled} onClick={() => input.current?.click()}>Choose {multiple ? "files" : "a file"}</Button>
      <input ref={input} type="file" aria-label={multiple ? "Choose files" : "Choose a file"} className="sr-only" tabIndex={-1} multiple={multiple} accept=".docx,.pdf,.txt" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
    </div>
  );
}
