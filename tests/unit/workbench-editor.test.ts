import { describe, expect, it } from "vitest";
import { blocksToDoc, docToBlocks } from "@/components/editor/convert";
import type { Block } from "@/lib/types";

describe("editor conversion", () => {
  const blocks: Block[] = [
    { type: "paragraph", runs: [{ text: "Plain " }, { text: "bold", bold: true }, { text: " both", bold: true, italic: true }, { text: "\nnext line [VERIFY: AUM]" }] },
    { type: "paragraph", runs: [] },
    { type: "list", ordered: false, items: [{ level: 0, runs: [{ text: "a" }] }, { level: 1, runs: [{ text: "b" }] }, { level: 2, runs: [{ text: "c" }] }, { level: 1, runs: [{ text: "d" }] }, { level: 0, runs: [{ text: "e", underline: true }] }] },
    { type: "list", ordered: true, items: [{ level: 0, runs: [{ text: "one" }] }, { level: 0, runs: [{ text: "two" }] }] },
    { type: "table", header: true, caption: "Personnel", rows: [["Role", "Count"], ["Analysts\n(senior)", ""]] },
    { type: "table", header: false, rows: [["x", "y"]] },
  ];
  it("round-trips every block type without loss", () => expect(docToBlocks(blocksToDoc(blocks))).toEqual(blocks));
  it("handles empty answers", () => expect(docToBlocks(blocksToDoc([]))).toEqual([]));
  it("pulls in list levels that skip a step", () => {
    const [list] = docToBlocks(blocksToDoc([{ type: "list", ordered: false, items: [{ level: 0, runs: [{ text: "a" }] }, { level: 3, runs: [{ text: "b" }] }] }]));
    expect(list).toMatchObject({ items: [{ level: 0 }, { level: 1 }] });
  });
});
