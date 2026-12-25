import "server-only";
import { EMBEDDING_DIM } from "@/server/db/schema";
import { env } from "@/server/env";
import { conceptsIn, contentStems } from "./concepts";

export interface EmbeddingProvider {
  /** Stored beside each vector. Vectors from different ids are never compared. */
  readonly id: string;
  readonly dim: number;
  embed(texts: string[], kind: "query" | "document"): Promise<number[][]>;
}
export class EmbeddingUnavailableError extends Error {
  constructor(message: string, readonly retryable = true) { super(message); this.name = "EmbeddingUnavailableError"; }
}

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}

/** Deterministic feature hashing over domain concepts, stems, stem pairs and character trigrams. */
class LocalHashEmbedder implements EmbeddingProvider {
  readonly id = "local-hash-v1";
  readonly dim = EMBEDDING_DIM;
  async embed(texts: string[]): Promise<number[][]> { return texts.map((s) => this.one(s)); }
  private one(s: string): number[] {
    const v = new Array<number>(this.dim).fill(0);
    const add = (feature: string, weight: number) => { const h = hash(feature); v[h % this.dim]! += (h & 0x80000000 ? -1 : 1) * weight; };
    const counts = new Map<string, number>();
    const bump = (k: string, w: number) => counts.set(k, (counts.get(k) ?? 0) + w);
    // The first line is the question; the rest is a short piece of the answer and counts for less.
    s.split("\n").forEach((line, i) => {
      const scale = i === 0 ? 1 : 0.18;
      const stems = contentStems(line);
      for (const k of conceptsIn(line)) { bump(`c:${k.id}`, 2.6 * scale); bump(`f:${k.family}`, 0.9 * scale); }
      stems.forEach((w, j) => {
        bump(`w:${w}`, scale);
        if (stems[j + 1]) bump(`b:${w}_${stems[j + 1]}`, 0.6 * scale);
        for (let g = 0; g + 3 <= w.length; g++) bump(`g:${w.slice(g, g + 3)}`, 0.12 * scale);
      });
    });
    for (const [k, w] of counts) add(k, Math.sign(w) * Math.sqrt(Math.abs(w)));
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  }
}

class VoyageEmbedder implements EmbeddingProvider {
  readonly dim = EMBEDDING_DIM;
  constructor(private key: string, private model: string) {}
  get id() { return `voyage:${this.model}`; }
  async embed(texts: string[], kind: "query" | "document"): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 64) {
      let res: Response;
      try {
        res = await fetch("https://api.voyageai.com/v1/embeddings", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.key}` },
          body: JSON.stringify({ input: texts.slice(i, i + 64), model: this.model, input_type: kind, output_dimension: this.dim }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch { throw new EmbeddingUnavailableError("The embedding service could not be reached"); }
      if (!res.ok) throw new EmbeddingUnavailableError(`The embedding service returned ${res.status}`, res.status === 429 || res.status >= 500);
      const json = (await res.json()) as { data?: { embedding: number[]; index: number }[] };
      const batch = (json.data ?? []).sort((a, b) => a.index - b.index).map((d) => d.embedding);
      if (batch.length !== Math.min(64, texts.length - i) || batch.some((e) => e.length !== this.dim)) throw new EmbeddingUnavailableError("The embedding service returned an unexpected shape", false);
      out.push(...batch);
    }
    return out;
  }
}

let provider: EmbeddingProvider | undefined;
export const embeddingProvider = (): EmbeddingProvider => (provider ??= env.voyageKey ? new VoyageEmbedder(env.voyageKey, env.voyageModel ?? "voyage-4-large") : new LocalHashEmbedder());

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
export const documentText = (pair: { sectionPath: string[]; questionText: string; answerMarkdown: string }) =>
  `${oneLine(`${pair.questionText} ${pair.sectionPath.at(-1) ?? ""}`)}\n${oneLine(pair.answerMarkdown).slice(0, 1200)}`;
export const queryText = (q: { sectionPath: string[]; questionText: string; subQuestions?: { text: string }[] }) =>
  oneLine([q.questionText, ...(q.subQuestions ?? []).map((s) => s.text).filter((s) => !q.questionText.includes(s)), q.sectionPath.at(-1) ?? ""].join(" "));
