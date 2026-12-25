import { mapText, p } from "@/lib/blocks";
import type { Block, ExportNarrative } from "@/lib/types";
import { verifyMarker } from "@/lib/verify";

export const NARRATIVE_MISSING_SUMMARY = verifyMarker("executive summary, to be drafted from approved answers");

/** Saved text, or a starting point built from the approved boilerplate templates. */
export function resolveNarrative(saved: ExportNarrative | null, boilerplate: Record<string, Block[]>, project: { title: string; prospect: string; strategy: string }): ExportNarrative {
  if (saved) return saved;
  const fill = (blocks: Block[]) => mapText(blocks, (s) => s.replace(/\{rfp_title\}/g, project.title).replace(/\{strategy\}/g, project.strategy).replace(/\{prospect\}/g, project.prospect));
  return {
    letter: {
      addressee: project.prospect || verifyMarker("addressee"),
      salutation: "Dear Members of the Selection Committee:",
      body: fill(boilerplate.transmittal_letter ?? []),
      signerName: verifyMarker("authorized signer"),
      signerTitle: verifyMarker("signer title"),
    },
    executiveSummary: [p(NARRATIVE_MISSING_SUMMARY)],
    certification: { statement: fill(boilerplate.certification ?? []), name: verifyMarker("authorized signer"), title: verifyMarker("signer title") },
  };
}
