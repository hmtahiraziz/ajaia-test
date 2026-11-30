import type { JSONContent } from "@tiptap/core";
import { generateJSON } from "@tiptap/html/server";
import mammoth from "mammoth";
import { marked } from "marked";
import {
  editorExtensions,
  EMPTY_DOCUMENT,
  isValidDocumentContent,
} from "@/lib/editor/extensions";
import { badRequest } from "@/lib/errors";
import {
  IMPORT_EXTENSIONS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_LABEL,
  type ImportExtension,
} from "@/lib/import/limits";
import { CONTENT_MAX_BYTES, DEFAULT_TITLE, TITLE_MAX_LENGTH } from "@/lib/validation";

export type ImportedDocument = { title: string; content: JSONContent };

const SUPPORTED_LIST = IMPORT_EXTENSIONS.join(", ");
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]; // "PK\x03\x04" — .docx is a ZIP archive

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot).toLowerCase();
}

function isSupported(extension: string): extension is ImportExtension {
  return (IMPORT_EXTENSIONS as readonly string[]).includes(extension);
}

export function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, "");
  const dot = base.lastIndexOf(".");
  const stem = (dot > 0 ? base.slice(0, dot) : base).trim();
  return stem.slice(0, TITLE_MAX_LENGTH) || DEFAULT_TITLE;
}

function decodeText(bytes: Uint8Array): string {
  if (bytes.includes(0)) {
    throw badRequest(
      "This file doesn't look like plain text. Save it as UTF-8 text and try again.",
      "invalid_file",
    );
  }
  // TextDecoder strips a UTF-8 byte order mark by default.
  return new TextDecoder("utf-8").decode(bytes).replace(/\r\n?/g, "\n");
}

/** Blank lines separate paragraphs; single newlines become line breaks. */
export function plainTextToDocument(text: string): JSONContent {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((block) => block.replace(/^\n+|\n+$/g, ""))
    .filter((block) => block.trim() !== "")
    .map((block): JSONContent => {
      const content: JSONContent[] = [];
      block.split("\n").forEach((line, index) => {
        if (index > 0) content.push({ type: "hardBreak" });
        if (line !== "") content.push({ type: "text", text: line });
      });
      return { type: "paragraph", content };
    });
  return paragraphs.length > 0 ? { type: "doc", content: paragraphs } : EMPTY_DOCUMENT;
}

/**
 * HTML never reaches the database or the browser: it is parsed against the
 * editor schema, so anything the editor does not support (scripts, images,
 * tables, inline styles) is dropped here.
 */
export function htmlToDocument(html: string): JSONContent {
  const content = generateJSON(html, editorExtensions) as JSONContent;
  if (!content.content || content.content.length === 0) return EMPTY_DOCUMENT;
  return content;
}

async function docxToDocument(bytes: Uint8Array): Promise<JSONContent> {
  const looksLikeZip = ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte);
  if (!looksLikeZip) {
    throw badRequest(
      "This file isn't a valid .docx document. Older .doc files aren't supported — save as .docx and try again.",
      "invalid_file",
    );
  }
  try {
    const { value: html } = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes) },
      // mammoth drops underline unless asked to keep it.
      { styleMap: ["u => u"] },
    );
    return htmlToDocument(html);
  } catch {
    throw badRequest(
      "We couldn't read this .docx file. It may be corrupted or password-protected.",
      "invalid_file",
    );
  }
}

/**
 * Turns an uploaded .txt, .md or .docx file into a new document.
 * Throws a 400 `AppError` with a user-facing message for anything unsupported.
 */
export async function convertFileToDocument(
  fileName: string,
  bytes: Uint8Array,
): Promise<ImportedDocument> {
  const extension = getExtension(fileName);
  if (!isSupported(extension)) {
    throw badRequest(
      `Unsupported file type. Upload one of: ${SUPPORTED_LIST}.`,
      "unsupported_file_type",
    );
  }
  if (bytes.byteLength === 0) {
    throw badRequest("This file is empty.", "empty_file");
  }
  if (bytes.byteLength > IMPORT_MAX_BYTES) {
    throw badRequest(
      `This file is too large. The limit is ${IMPORT_MAX_LABEL}.`,
      "file_too_large",
    );
  }

  let content: JSONContent;
  if (extension === ".txt") {
    content = plainTextToDocument(decodeText(bytes));
  } else if (extension === ".md") {
    const html = await marked.parse(decodeText(bytes), { gfm: true });
    content = htmlToDocument(html);
  } else {
    content = await docxToDocument(bytes);
  }

  if (!isValidDocumentContent(content)) {
    throw badRequest("We couldn't convert this file into a document.", "invalid_file");
  }
  if (Buffer.byteLength(JSON.stringify(content), "utf8") > CONTENT_MAX_BYTES) {
    throw badRequest(
      "This file has too much content to import as a single document.",
      "file_too_large",
    );
  }
  return { title: titleFromFileName(fileName), content };
}
