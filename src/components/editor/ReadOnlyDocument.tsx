"use client";

import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { editorExtensions } from "@/lib/editor/extensions";

/** Renders document JSON with the editor's own schema, without editing. */
export function ReadOnlyDocument({ content }: { content: JSONContent }) {
  const editor = useEditor({
    extensions: editorExtensions,
    content,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { class: "doc-content" } },
  });
  return <EditorContent editor={editor} />;
}
