import type { JSONContent } from "@tiptap/core";
import { isSafeLinkHref } from "@/lib/editor/links";

/**
 * Serializes a document to Markdown. Pure and dependency-free so it is easy
 * to unit test. Markdown has no underline, so underline is written as <u>,
 * which every common Markdown renderer accepts.
 */

type Mark = NonNullable<JSONContent["marks"]>[number];

const MARK_ORDER = ["link", "bold", "italic", "strike", "underline", "code"];

function escapeText(text: string): string {
  return text.replace(/([\\`*_[\]<>])/g, "\\$1");
}

function wrapWithMark(text: string, mark: Mark): string {
  switch (mark.type) {
    case "bold":
      return `**${text}**`;
    case "italic":
      return `*${text}*`;
    case "strike":
      return `~~${text}~~`;
    case "underline":
      return `<u>${text}</u>`;
    case "link":
      return isSafeLinkHref(mark.attrs?.href) ? `[${text}](${mark.attrs.href})` : text;
    default:
      return text;
  }
}

function serializeText(node: JSONContent): string {
  const text = node.text ?? "";
  const marks = [...(node.marks ?? [])].sort(
    (a, b) => MARK_ORDER.indexOf(b.type) - MARK_ORDER.indexOf(a.type),
  );
  const isCode = marks.some((mark) => mark.type === "code");
  // Emphasis markers must hug the text, so keep surrounding spaces outside.
  const leading = text.match(/^\s*/)?.[0] ?? "";
  const trailing = text.slice(leading.length).match(/\s*$/)?.[0] ?? "";
  const core = text.slice(leading.length, text.length - trailing.length);
  if (core === "") return text;

  let output = isCode ? `\`${core}\`` : escapeText(core);
  for (const mark of marks) output = wrapWithMark(output, mark);
  return `${leading}${output}${trailing}`;
}

function serializeInline(nodes: JSONContent[] | undefined): string {
  return (nodes ?? [])
    .map((node) => {
      if (node.type === "text") return serializeText(node);
      if (node.type === "hardBreak") return "  \n";
      return "";
    })
    .join("");
}

function indent(text: string, prefix: string): string {
  return text
    .split("\n")
    .map((line) => (line === "" ? "" : prefix + line))
    .join("\n");
}

function serializeList(node: JSONContent, ordered: boolean): string {
  const start = Number(node.attrs?.start ?? 1);
  return (node.content ?? [])
    .map((item, index) => {
      const marker = ordered ? `${start + index}. ` : "- ";
      const body = serializeBlocks(item.content, "\n");
      const [first = "", ...rest] = body.split("\n");
      const continuation = indent(rest.join("\n"), " ".repeat(marker.length));
      return marker + first + (rest.length > 0 ? `\n${continuation}` : "");
    })
    .join("\n");
}

function serializeBlock(node: JSONContent): string {
  switch (node.type) {
    case "paragraph":
      return serializeInline(node.content);
    case "heading": {
      const level = Math.min(Math.max(Number(node.attrs?.level ?? 1), 1), 6);
      return `${"#".repeat(level)} ${serializeInline(node.content)}`;
    }
    case "bulletList":
      return serializeList(node, false);
    case "orderedList":
      return serializeList(node, true);
    case "blockquote":
      return serializeBlocks(node.content, "\n\n")
        .split("\n")
        .map((line) => (line === "" ? ">" : `> ${line}`))
        .join("\n");
    case "codeBlock": {
      const language = String(node.attrs?.language ?? "");
      const code = (node.content ?? []).map((child) => child.text ?? "").join("");
      return `\`\`\`${language}\n${code}\n\`\`\``;
    }
    case "horizontalRule":
      return "---";
    default:
      return serializeInline(node.content);
  }
}

function serializeBlocks(nodes: JSONContent[] | undefined, separator: string): string {
  return (nodes ?? []).map(serializeBlock).join(separator);
}

export function documentToMarkdown(document: JSONContent): string {
  const body = serializeBlocks(document.content, "\n\n").trim();
  return body === "" ? "" : `${body}\n`;
}

/** A safe download file name derived from the document title. */
export function markdownFileName(title: string): string {
  const stem = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${stem || "document"}.md`;
}
