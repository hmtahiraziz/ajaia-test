/**
 * The Yjs fragment the editor binds to. Shared by the server-side conversion
 * helpers and the Collaboration extension on the client; they must agree.
 */
export const YDOC_FIELD = "default";

/**
 * How long after someone stops typing the editor asks for the document to be
 * kept as a version. Shared so the browser timer and the server check agree.
 */
export const VERSION_AFTER_IDLE_MS = 30_000;
