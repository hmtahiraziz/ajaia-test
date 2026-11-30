import { getSchema, type JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";

/**
 * The document schema, shared by the browser editor, the server-side file
 * import and server-side content validation. Keeping one list guarantees that
 * anything the server stores is something the editor can render.
 *
 * StarterKit (Tiptap 3) includes: paragraphs, headings, bold, italic,
 * underline, strike, inline code, links, bullet and ordered lists,
 * blockquote, code block, horizontal rule, hard break and undo/redo.
 */
export const HEADING_LEVELS = [1, 2, 3] as const;

export const editorExtensions = [
  StarterKit.configure({
    heading: { levels: [...HEADING_LEVELS] },
    link: { openOnClick: false, autolink: true },
  }),
];

export const EMPTY_DOCUMENT: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

let cachedSchema: Schema | undefined;

export function getDocumentSchema(): Schema {
  cachedSchema ??= getSchema(editorExtensions);
  return cachedSchema;
}

/**
 * True when `content` is a structurally valid document for our schema:
 * known node and mark types, valid nesting, valid attributes.
 */
export function isValidDocumentContent(content: unknown): content is JSONContent {
  try {
    const node = getDocumentSchema().nodeFromJSON(content);
    node.check();
    return node.type.name === "doc";
  } catch {
    return false;
  }
}

export function isEmptyDocument(content: JSONContent): boolean {
  try {
    return getDocumentSchema().nodeFromJSON(content).textContent.trim() === "";
  } catch {
    return false;
  }
}
