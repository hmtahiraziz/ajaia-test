import { describe, expect, it } from "vitest";
import { documentToMarkdown, markdownFileName } from "@/lib/export/markdown";
import { convertFileToDocument } from "@/lib/import/convert";

const text = (value: string, ...marks: string[]) => ({
  type: "text",
  text: value,
  ...(marks.length > 0 ? { marks: marks.map((type) => ({ type })) } : {}),
});

const item = (value: string) => ({
  type: "listItem",
  content: [{ type: "paragraph", content: [text(value)] }],
});

describe("markdown export", () => {
  it("serializes headings, marks and lists", () => {
    const markdown = documentToMarkdown({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [text("Summary")] },
        {
          type: "paragraph",
          content: [
            text("Plain, "),
            text("bold", "bold"),
            text(", "),
            text("italic", "italic"),
            text(" and "),
            text("underlined", "underline"),
            text("."),
          ],
        },
        { type: "bulletList", content: [item("apples"), item("pears")] },
        { type: "orderedList", attrs: { start: 3 }, content: [item("three"), item("four")] },
      ],
    });

    expect(markdown).toBe(
      [
        "## Summary",
        "",
        "Plain, **bold**, *italic* and <u>underlined</u>.",
        "",
        "- apples",
        "- pears",
        "",
        "3. three",
        "4. four",
        "",
      ].join("\n"),
    );
  });

  it("indents nested lists under their parent item", () => {
    const markdown = documentToMarkdown({
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [text("parent")] },
                { type: "bulletList", content: [item("child")] },
              ],
            },
          ],
        },
      ],
    });

    expect(markdown).toBe("- parent\n  - child\n");
  });

  it("escapes characters that Markdown would treat as formatting", () => {
    const markdown = documentToMarkdown({
      type: "doc",
      content: [{ type: "paragraph", content: [text("2 * 3 = 6 and [not a link]")] }],
    });

    expect(markdown).toBe("2 \\* 3 = 6 and \\[not a link\\]\n");
  });

  it("survives an import → export round trip", async () => {
    const source = "# Title\n\nSome **bold** text.\n\n- one\n- two\n";
    const { content } = await convertFileToDocument("doc.md", new TextEncoder().encode(source));

    expect(documentToMarkdown(content)).toBe(source);
  });

  it("builds a safe download file name", () => {
    expect(markdownFileName("Q3 Plan: Draft/Final")).toBe("Q3-Plan-DraftFinal.md");
    expect(markdownFileName("///")).toBe("document.md");
  });
});
