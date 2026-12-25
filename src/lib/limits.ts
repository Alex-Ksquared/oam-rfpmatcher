import { blocksToCountableText } from "./blocks";
import { countSentences, countWords } from "./text";
import type { Block, Limits, LimitStatus } from "./types";

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+|${Object.keys(NUMBER_WORDS).join("|")})(?:\s*\(\d+\))?`;
const UNIT = String.raw`(words?|characters?|chars?|sentences?)`;
const PATTERNS = [
  new RegExp(String.raw`(?:no more than|not (?:to )?exceed(?:ing)?|not more than|maximum(?: of)?|max\.?(?: of)?|up to|at most|limit(?:ed)?(?: your (?:response|answer|reply))?(?: of| to|:)?|within|under|fewer than|less than|in)\s*:?\s*${NUM}[\s-]*${UNIT}`, "gi"),
  new RegExp(String.raw`${NUM}[\s-]*${UNIT}(?:\s*\w*)?\s*(?:or (?:less|fewer)|max(?:imum)?|limit)`, "gi"),
];

/** Reads stated limits such as "5 sentences or less" or "no more than 250 words". */
export function detectLimits(s: string): Limits {
  const limits: Limits = {};
  for (const pattern of PATTERNS) {
    for (const m of s.matchAll(pattern)) {
      const value = NUMBER_WORDS[m[1]!.toLowerCase()] ?? Number(m[1]!.replace(/,/g, ""));
      const key = /^word/i.test(m[2]!) ? "words" : /^char/i.test(m[2]!) ? "chars" : "sentences";
      if (value > 0) limits[key] = Math.min(limits[key] ?? Infinity, value);
    }
  }
  return limits;
}

export const hasLimits = (l: Limits): boolean => !!(l.words || l.chars || l.sentences);

export function describeLimits(l: Limits): string {
  return [
    l.words && `${l.words.toLocaleString("en-US")} words`,
    l.chars && `${l.chars.toLocaleString("en-US")} characters`,
    l.sentences && `${l.sentences} ${l.sentences === 1 ? "sentence" : "sentences"}`,
  ].filter(Boolean).join(", ");
}

export function limitStatus(blocks: Block[], limits: Limits): LimitStatus {
  const content = blocksToCountableText(blocks);
  const words = countWords(content), chars = content.replace(/\n/g, "").length, sentences = countSentences(content);
  const messages: string[] = [];
  if (limits.words && words > limits.words) messages.push(`${words} of ${limits.words} words`);
  if (limits.chars && chars > limits.chars) messages.push(`${chars} of ${limits.chars} characters`);
  if (limits.sentences && sentences > limits.sentences) messages.push(`${sentences} of ${limits.sentences} sentences`);
  return { words, chars, sentences, over: messages.length > 0, messages };
}
