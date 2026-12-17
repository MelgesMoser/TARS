import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import Link from "@tiptap/extension-link";
import Highlight from "@tiptap/extension-highlight";
import Underline from "@tiptap/extension-underline";
import Placeholder from "@tiptap/extension-placeholder";
import { useEffect } from "react";
import "./TarsRichTextEditor.css";

const extensions = [
  StarterKit,
  Underline,
  Highlight,
  Link.configure({ openOnClick: false, autolink: true, defaultProtocol: "https" }),
  TableKit.configure({ table: { resizable: true } }),
  Placeholder.configure({ placeholder: "Comece a escrever suas anotações…" }),
];

export default function TarsRichTextEditor({ content, onChange, editable = true }) {
  const editor = useEditor({
    extensions,
    content,
    editable,
    immediatelyRender: false,
    onUpdate: ({ editor: current }) => onChange?.(current.getJSON()),
  });

  useEffect(() => {
    if (editor && content && JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) {
      editor.commands.setContent(content, { emitUpdate: false });
    }
  }, [content, editor]);

  if (!editor) return <div className="tars-editor-loading">Preparando seu caderno…</div>;
  const action = (label, run, active = false) => (
    <button type="button" key={label} title={label} aria-label={label} className={active ? "active" : ""}
      onMouseDown={(event) => event.preventDefault()} onClick={run}>{label}</button>
  );

  return <div className="tars-rich-editor">
    <div className="tars-editor-toolbar" role="toolbar" aria-label="Formatação do texto">
      {action("Título", () => editor.chain().focus().toggleHeading({ level: 2 }).run(), editor.isActive("heading", { level: 2 }))}
      {action("Subtítulo", () => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive("heading", { level: 3 }))}
      <span aria-hidden="true" />
      {action("Negrito", () => editor.chain().focus().toggleBold().run(), editor.isActive("bold"))}
      {action("Itálico", () => editor.chain().focus().toggleItalic().run(), editor.isActive("italic"))}
      {action("Sublinhar", () => editor.chain().focus().toggleUnderline().run(), editor.isActive("underline"))}
      {action("Destacar", () => editor.chain().focus().toggleHighlight().run(), editor.isActive("highlight"))}
      <span aria-hidden="true" />
      {action("Lista", () => editor.chain().focus().toggleBulletList().run(), editor.isActive("bulletList"))}
      {action("Lista numerada", () => editor.chain().focus().toggleOrderedList().run(), editor.isActive("orderedList"))}
      {action("Citação", () => editor.chain().focus().toggleBlockquote().run(), editor.isActive("blockquote"))}
      {action("Código", () => editor.chain().focus().toggleCodeBlock().run(), editor.isActive("codeBlock"))}
      {action("Tabela", () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
      {action("Link", () => {
        const previous = editor.getAttributes("link").href || "";
        const href = window.prompt("Endereço do link", previous);
        if (href === null) return;
        if (!href.trim()) editor.chain().focus().unsetLink().run();
        else editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
      }, editor.isActive("link"))}
    </div>
    <EditorContent editor={editor} className="tars-editor-content" />
  </div>;
}
