"use client";
import { Extension, type Editor } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, IndentDecrease, IndentIncrease, Italic, List, ListOrdered, Redo2, Table2, Undo2 } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from "react";
import { Button, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Block } from "@/lib/types";
import { VERIFY_PATTERN } from "@/lib/verify";
import { blocksToDoc, docToBlocks } from "./convert";

export type AnswerEditorHandle = {
  /** Inserts at the cursor, or at the end when the editor has not been focused. */
  insertBlocks: (blocks: Block[]) => void;
  focus: () => void;
};

const VerifyHighlight = Extension.create({
  name: "verifyHighlight",
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey("verifyHighlight"),
      props: {
        decorations(state) {
          const marks: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            if (!node.isTextblock) return;
            const text = node.textBetween(0, node.content.size, undefined, "\n");
            for (const m of text.matchAll(VERIFY_PATTERN)) marks.push(Decoration.inline(pos + 1 + m.index, pos + 1 + m.index + m[0].length, { class: "verify-mark" }));
            return false;
          });
          return DecorationSet.create(state.doc, marks);
        },
      },
    })];
  },
});
const CaptionedTable = Table.extend({
  addAttributes() { return { ...this.parent?.(), caption: { default: null, rendered: false } }; },
});

const extensions = [
  StarterKit.configure({ heading: false, blockquote: false, code: false, codeBlock: false, horizontalRule: false, strike: false, link: false }),
  CaptionedTable.configure({ resizable: false }),
  TableRow,
  TableHeader.extend({ content: "paragraph+" }),
  TableCell.extend({ content: "paragraph+" }),
  VerifyHighlight,
];

export function AnswerEditor({ blocks, onChange, readOnly = false, ariaLabel, ref, className }: {
  blocks: Block[]; onChange?: (blocks: Block[]) => void; readOnly?: boolean; ariaLabel: string; ref?: Ref<AnswerEditorHandle>; className?: string;
}) {
  const emitted = useRef(blocks);
  const change = useRef(onChange);
  const touched = useRef(false);
  useEffect(() => { change.current = onChange; });

  const editor = useEditor({
    extensions,
    content: blocksToDoc(blocks),
    editable: !readOnly,
    immediatelyRender: false,
    editorProps: { attributes: { class: "answer min-h-28 px-4 py-3 outline-none", role: "textbox", "aria-multiline": "true", "aria-label": ariaLabel } },
    onFocus: () => { touched.current = true; },
    onUpdate: ({ editor: e }) => {
      emitted.current = docToBlocks(e.getJSON());
      change.current?.(emitted.current);
    },
  });

  useEffect(() => { if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly, false); }, [editor, readOnly]);
  // Content that did not come from this editor (a new draft, a restored version) replaces the document.
  useEffect(() => {
    if (!editor || blocks === emitted.current) return;
    emitted.current = blocks;
    editor.commands.setContent(blocksToDoc(blocks), { emitUpdate: false });
  }, [editor, blocks]);

  useImperativeHandle(ref, () => ({
    insertBlocks: (next) => {
      if (!editor) return;
      const content = blocksToDoc(next).content ?? [];
      if (editor.isEmpty) editor.commands.setContent({ type: "doc", content }, { emitUpdate: true });
      else editor.chain().insertContentAt(touched.current ? editor.state.selection.$to.after(1) : editor.state.doc.content.size, content).run();
      editor.commands.focus();
    },
    focus: () => { editor?.commands.focus(); },
  }), [editor]);

  return (
    <div className={cn("rounded-md border border-line-strong bg-surface focus-within:border-focus", readOnly && "border-line bg-canvas", className)}>
      {!readOnly && (editor ? <Toolbar editor={editor} /> : <div className="h-10 border-b border-line" />)}
      <EditorContent editor={editor} />
    </div>
  );
}

function Tool({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <Button variant="ghost" size="icon" className={cn("size-7", active && "bg-navy-soft text-navy")} aria-label={label} title={label} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</Button>;
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"), table: e.isActive("table"),
      canIndent: e.can().sinkListItem("listItem"), canOutdent: e.can().liftListItem("listItem"), canUndo: e.can().undo(), canRedo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  return (
    <div role="toolbar" aria-label="Formatting" className="flex h-10 items-center gap-0.5 border-b border-line px-1.5">
      <Tool label="Bold" active={s.bold} onClick={() => run().toggleBold().run()}><Bold /></Tool>
      <Tool label="Italic" active={s.italic} onClick={() => run().toggleItalic().run()}><Italic /></Tool>
      <span className="mx-1 h-4 w-px bg-line" />
      <Tool label="Bulleted list" active={s.bullet} onClick={() => run().toggleBulletList().run()}><List /></Tool>
      <Tool label="Numbered list" active={s.ordered} onClick={() => run().toggleOrderedList().run()}><ListOrdered /></Tool>
      <Tool label="Indent" disabled={!s.canIndent} onClick={() => run().sinkListItem("listItem").run()}><IndentIncrease /></Tool>
      <Tool label="Outdent" disabled={!s.canOutdent} onClick={() => run().liftListItem("listItem").run()}><IndentDecrease /></Tool>
      <span className="mx-1 h-4 w-px bg-line" />
      {s.table ? (
        <Menu>
          <MenuTrigger asChild><Button variant="ghost" size="sm" className="bg-navy-soft text-navy"><Table2 />Table</Button></MenuTrigger>
          <MenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
            <MenuItem onSelect={() => run().addRowBefore().run()}>Add row above</MenuItem>
            <MenuItem onSelect={() => run().addRowAfter().run()}>Add row below</MenuItem>
            <MenuItem onSelect={() => run().addColumnBefore().run()}>Add column left</MenuItem>
            <MenuItem onSelect={() => run().addColumnAfter().run()}>Add column right</MenuItem>
            <MenuItem onSelect={() => run().toggleHeaderRow().run()}>Toggle header row</MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => run().deleteRow().run()}>Delete row</MenuItem>
            <MenuItem onSelect={() => run().deleteColumn().run()}>Delete column</MenuItem>
            <MenuItem className="text-danger" onSelect={() => run().deleteTable().run()}>Delete table</MenuItem>
          </MenuContent>
        </Menu>
      ) : <Tool label="Insert table" onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 /></Tool>}
      <span className="flex-1" />
      <Tool label="Undo" disabled={!s.canUndo} onClick={() => run().undo().run()}><Undo2 /></Tool>
      <Tool label="Redo" disabled={!s.canRedo} onClick={() => run().redo().run()}><Redo2 /></Tool>
    </div>
  );
}
