import type { JSONContent } from "@tiptap/react";
import { mergeRuns, normalizeTable, plain } from "@/lib/blocks";
import type { Block, Inline, ListBlock } from "@/lib/types";

const marksOf = (r: Inline) => [r.bold && { type: "bold" }, r.italic && { type: "italic" }, r.underline && { type: "underline" }].filter((m): m is { type: string } => !!m);

function runsToContent(runs: Inline[]): JSONContent[] {
  return mergeRuns(runs).flatMap((run) => {
    const marks = marksOf(run);
    return run.text.split("\n").flatMap((part, i): JSONContent[] => [
      ...(i > 0 ? [{ type: "hardBreak" }] : []),
      ...(part ? [{ type: "text", text: part, ...(marks.length && { marks }) }] : []),
    ]);
  });
}
const paragraph = (runs: Inline[]): JSONContent => {
  const content = runsToContent(runs);
  return { type: "paragraph", ...(content.length && { content }) };
};

function listToContent(list: ListBlock): JSONContent {
  const type = list.ordered ? "orderedList" : "bulletList";
  const root: JSONContent = { type, content: [] };
  const stack = [root];
  for (const item of list.items) {
    // A level can only be one deeper than the item above it.
    const level = Math.min(item.level, stack.length - 1 + (stack.at(-1)!.content!.length ? 1 : 0));
    stack.length = Math.min(stack.length, level + 1);
    if (stack.length < level + 1) {
      const nested: JSONContent = { type, content: [] };
      stack.at(-1)!.content!.at(-1)!.content!.push(nested);
      stack.push(nested);
    }
    stack.at(-1)!.content!.push({ type: "listItem", content: [paragraph(item.runs)] });
  }
  return root;
}

export function blocksToDoc(blocks: Block[]): JSONContent {
  const content = blocks.map((b): JSONContent => {
    if (b.type === "paragraph") return paragraph(b.runs);
    if (b.type === "list") return listToContent(b);
    return {
      type: "table",
      attrs: { caption: b.caption ?? null },
      content: b.rows.map((row, i) => ({
        type: "tableRow",
        content: row.map((cell) => ({ type: b.header && i === 0 ? "tableHeader" : "tableCell", content: [paragraph(cell ? [{ text: cell }] : [])] })),
      })),
    };
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

function contentToRuns(nodes: JSONContent[] | undefined): Inline[] {
  return mergeRuns((nodes ?? []).map((n): Inline => {
    if (n.type === "hardBreak") return { text: "\n" };
    const has = (type: string) => n.marks?.some((m) => m.type === type);
    return { text: n.text ?? "", ...(has("bold") && { bold: true }), ...(has("italic") && { italic: true }), ...(has("underline") && { underline: true }) };
  }));
}

function collectItems(list: JSONContent, level: number, out: ListBlock["items"]): void {
  for (const item of list.content ?? []) {
    const parts = item.content ?? [];
    const runs = parts.filter((n) => n.type === "paragraph").flatMap((n, i) => [...(i ? [{ text: "\n" }] : []), ...contentToRuns(n.content)]);
    out.push({ level, runs: mergeRuns(runs) });
    for (const nested of parts) if (nested.type === "bulletList" || nested.type === "orderedList") collectItems(nested, level + 1, out);
  }
}

export function docToBlocks(doc: JSONContent): Block[] {
  const blocks: Block[] = [];
  for (const node of doc.content ?? []) {
    if (node.type === "bulletList" || node.type === "orderedList") {
      const items: ListBlock["items"] = [];
      collectItems(node, 0, items);
      blocks.push({ type: "list", ordered: node.type === "orderedList", items });
    } else if (node.type === "table") {
      const rows = (node.content ?? []).map((row) => (row.content ?? []).map((cell) => (cell.content ?? []).map((n) => plain(contentToRuns(n.content))).join("\n")));
      const header = !!node.content?.[0]?.content?.length && node.content[0].content.every((c) => c.type === "tableHeader");
      blocks.push(normalizeTable(rows, header, (node.attrs?.caption as string | null) ?? undefined));
    } else {
      blocks.push({ type: "paragraph", runs: contentToRuns(node.content) });
    }
  }
  // The editor keeps an empty line at the end so there is always somewhere to type.
  while (blocks.length) {
    const last = blocks.at(-1)!;
    if (last.type !== "paragraph" || last.runs.length) break;
    blocks.pop();
  }
  return blocks;
}
