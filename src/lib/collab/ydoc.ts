import type { JSONContent } from "@tiptap/core";
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from "@tiptap/y-tiptap";
import type * as Y from "yjs";
import { YDOC_FIELD } from "@/lib/collab/constants";
import { EMPTY_DOCUMENT, getDocumentSchema } from "@/lib/editor/extensions";

export { YDOC_FIELD };

/**
 * Round-trips content through the editor schema so that two equal documents
 * always serialize identically (attribute defaults filled in, same key
 * order). Needed to tell "the content changed" from "same content, written
 * by a different producer".
 */
export function canonicalContent(content: JSONContent): JSONContent {
  return getDocumentSchema().nodeFromJSON(content).toJSON() as JSONContent;
}

/** Builds the initial shared document for content that has none yet. */
export function yDocFromContent(content: JSONContent): Y.Doc {
  return prosemirrorJSONToYDoc(getDocumentSchema(), content, YDOC_FIELD);
}

/** The readable JSON snapshot of a shared document, in canonical form. */
export function contentFromYDoc(ydoc: Y.Doc): JSONContent {
  const json = yDocToProsemirrorJSON(ydoc, YDOC_FIELD) as JSONContent;
  if (!json.content || json.content.length === 0) return EMPTY_DOCUMENT;
  return canonicalContent(json);
}
