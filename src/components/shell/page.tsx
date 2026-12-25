import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Wraps the content of every signed-in page. `normal` and `wide` scroll inside padded margins.
 * `full` hands over the whole viewport beside the sidebar and leaves scrolling to its children.
 */
export function Page({ children, width = "normal" }: { children: ReactNode; width?: "normal" | "wide" | "full" }) {
  if (width === "full") return <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className={cn("mx-auto px-5 py-7 lg:px-9", width === "wide" ? "max-w-[1560px]" : "max-w-6xl")}>{children}</div>
    </div>
  );
}
