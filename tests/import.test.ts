import { describe, expect, it } from "vitest";
import { isValidDocumentContent } from "@/lib/editor/extensions";
import { convertFileToDocument, titleFromFileName } from "@/lib/import/convert";
import { IMPORT_MAX_BYTES } from "@/lib/import/limits";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("file import", () => {
  it("turns a .txt file into paragraphs and keeps single line breaks", async () => {
    const { title, content } = await convertFileToDocument(
      "Meeting notes.txt",
      bytes("First line\nsecond line\r\n\r\nNext paragraph"),
    );

    expect(title).toBe("Meeting notes");
    expect(content).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "First line" },
            { type: "hardBreak" },
            { type: "text", text: "second line" },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "Next paragraph" }] },
      ],
    });
  });

  it("maps Markdown headings, lists and emphasis onto editor nodes", async () => {
    const markdown = [
      "# Launch plan",
      "",
      "Some **bold** and *italic* text.",
      "",
      "- one",
      "- two",
      "",
      "1. first",
      "2. second",
    ].join("\n");

    const { content } = await convertFileToDocument("plan.md", bytes(markdown));
    const types = content.content?.map((node) => node.type);

    expect(types).toEqual(["heading", "paragraph", "bulletList", "orderedList"]);
    expect(content.content?.[0]).toMatchObject({
      attrs: { level: 1 },
      content: [{ type: "text", text: "Launch plan" }],
    });
    const marks = content.content?.[1].content?.flatMap(
      (node) => node.marks?.map((mark) => mark.type) ?? [],
    );
    expect(marks).toEqual(["bold", "italic"]);
    expect(content.content?.[2].content).toHaveLength(2);
    expect(isValidDocumentContent(content)).toBe(true);
  });

  it("drops scripts and unsupported HTML from Markdown instead of storing them", async () => {
    const { content } = await convertFileToDocument(
      "unsafe.md",
      bytes('Hello <script>alert("x")</script><img src="x" onerror="alert(1)"> world'),
    );

    const serialized = JSON.stringify(content);
    expect(serialized).not.toContain("script");
    expect(serialized).not.toContain("onerror");
    expect(serialized).toContain("Hello");
  });

  it("rejects unsupported types, empty files, oversized files and fake .docx files", async () => {
    await expect(convertFileToDocument("photo.png", bytes("x"))).rejects.toMatchObject({
      status: 400,
      code: "unsupported_file_type",
    });
    await expect(convertFileToDocument("empty.txt", bytes(""))).rejects.toMatchObject({
      status: 400,
      code: "empty_file",
    });
    await expect(
      convertFileToDocument("big.txt", new Uint8Array(IMPORT_MAX_BYTES + 1).fill(97)),
    ).rejects.toMatchObject({ status: 400, code: "file_too_large" });
    await expect(
      convertFileToDocument("renamed.docx", bytes("this is not a zip archive")),
    ).rejects.toMatchObject({ status: 400, code: "invalid_file" });
  });

  it("derives a title from the file name", () => {
    expect(titleFromFileName("Q3 report.final.docx")).toBe("Q3 report.final");
    expect(titleFromFileName("C:\\Users\\me\\notes.txt")).toBe("notes");
    expect(titleFromFileName(".md")).toBe(".md");
  });
});
