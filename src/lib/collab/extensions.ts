import { Collaboration } from "@tiptap/extension-collaboration";
import StarterKit from "@tiptap/starter-kit";
import type * as Y from "yjs";
import { YDOC_FIELD } from "@/lib/collab/constants";
import { STARTER_KIT_OPTIONS } from "@/lib/editor/extensions";

/**
 * The editor's extensions when bound to a shared Yjs document. Same schema
 * as `editorExtensions`; only undo/redo differs, because in a shared
 * document "undo" must revert your own changes, not a collaborator's.
 */
export function createCollaborativeExtensions(ydoc: Y.Doc) {
  return [
    StarterKit.configure({ ...STARTER_KIT_OPTIONS, undoRedo: false }),
    Collaboration.configure({ document: ydoc, field: YDOC_FIELD }),
  ];
}
