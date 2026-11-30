/**
 * Upload limits, in a dependency-free module so the same values drive the
 * server-side validation, the file picker and the help text in the UI.
 */
export const IMPORT_EXTENSIONS = [".txt", ".md", ".docx"] as const;
export type ImportExtension = (typeof IMPORT_EXTENSIONS)[number];

export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_MAX_LABEL = "2 MB";

export const IMPORT_ACCEPT = IMPORT_EXTENSIONS.join(",");
export const IMPORT_HELP_TEXT = `Supported files: ${IMPORT_EXTENSIONS.join(", ")} · up to ${IMPORT_MAX_LABEL}`;
