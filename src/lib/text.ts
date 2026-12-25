/** Lowercase, straighten punctuation and collapse whitespace so two copies of a question compare equal. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[^\p{L}\p{N}%$'&/-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whitespace-insensitive form used to prove that extracted text exists in the source document. */
export function squash(s: string): string {
  return s.normalize("NFKC").replace(/\s+/g, "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').toLowerCase();
}

export function countWords(s: string): number {
  return (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,%$&/@-]*/gu) ?? []).length;
}

const ABBREVIATIONS = /\b(?:Inc|Ltd|LLC|Co|Corp|Mr|Ms|Mrs|Dr|vs|e\.g|i\.e|etc|No|U\.S|U\.K|St|Jr|Sr|approx|Fig|Sec)\.$/i;

export function countSentences(s: string): number {
  let count = 0;
  for (const line of s.split(/\n+/)) {
    const text = line.trim();
    if (!text) continue;
    let start = 0;
    const ends = /[.!?]+["')\]\u201D]*(?=\s+["'(\[\u201C]?[\p{Lu}\p{N}]|\s*$)/gu;
    let match: RegExpExecArray | null;
    while ((match = ends.exec(text))) {
      const upTo = text.slice(start, match.index + 1);
      if (ABBREVIATIONS.test(upTo) && ends.lastIndex < text.length) continue;
      if (countWords(upTo) > 0) count++;
      start = ends.lastIndex;
    }
    if (countWords(text.slice(start)) > 0) count++;
  }
  return count;
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
