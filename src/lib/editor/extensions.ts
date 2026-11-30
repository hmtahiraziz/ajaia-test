import { getSchema, type JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { isSafeLinkHref } from "./links";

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

export const STARTER_KIT_OPTIONS = {
  heading: { levels: [...HEADING_LEVELS] },
  link: { openOnClick: false, autolink: true },
};

export const editorExtensions = [StarterKit.configure(STARTER_KIT_OPTIONS)];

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
 * known node and mark types, valid nesting, valid attributes, and no link
 * that could run script. The editor already refuses to render such links;
 * rejecting them here means they are never stored in the first place.
 */
export function isValidDocumentContent(content: unknown): content is JSONContent {
  try {
    const node = getDocumentSchema().nodeFromJSON(content);
    node.check();
    if (node.type.name !== "doc") return false;

    let hasUnsafeLink = false;
    node.descendants((child) => {
      for (const mark of child.marks) {
        if (mark.type.name === "link" && !isSafeLinkHref(mark.attrs.href)) {
          hasUnsafeLink = true;
        }
      }
      return !hasUnsafeLink;
    });
    return !hasUnsafeLink;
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
