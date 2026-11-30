import { describe, expect, it } from "vitest";
import { isValidDocumentContent } from "@/lib/editor/extensions";
import { isSafeLinkHref } from "@/lib/editor/links";
import { contentSchema, createShareSchema, titleSchema } from "@/lib/validation";

const linkDoc = (href: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "click", marks: [{ type: "link", attrs: { href } }] }],
    },
  ],
});

describe("document content validation", () => {
  it("accepts a normal document", () => {
    expect(
      contentSchema.safeParse({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }],
      }).success,
    ).toBe(true);
  });

  it("rejects unknown nodes, a non-doc root and non-objects", () => {
    expect(isValidDocumentContent({ type: "doc", content: [{ type: "iframe" }] })).toBe(false);
    expect(isValidDocumentContent({ type: "paragraph" })).toBe(false);
    expect(contentSchema.safeParse("<p>html</p>").success).toBe(false);
    expect(contentSchema.safeParse(null).success).toBe(false);
  });

  it("rejects links that could run script, and keeps ordinary ones", () => {
    expect(isValidDocumentContent(linkDoc("https://example.com"))).toBe(true);
    expect(isValidDocumentContent(linkDoc("mailto:team@example.com"))).toBe(true);
    expect(isValidDocumentContent(linkDoc("javascript:alert(1)"))).toBe(false);
    expect(isValidDocumentContent(linkDoc("  JavaScript:alert(1)"))).toBe(false);
    expect(isValidDocumentContent(linkDoc("data:text/html,<script>1</script>"))).toBe(false);
    expect(isSafeLinkHref("/relative/path")).toBe(true);
  });

  it("rejects content over the size limit", () => {
    const huge = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(1_000_001) }] }],
    };
    expect(contentSchema.safeParse(huge).success).toBe(false);
  });
});

describe("input validation", () => {
  it("trims titles and rejects empty or over-long ones", () => {
    expect(titleSchema.parse("  Plan  ")).toBe("Plan");
    expect(titleSchema.safeParse("   ").success).toBe(false);
    expect(titleSchema.safeParse("x".repeat(201)).success).toBe(false);
  });

  it("normalizes share emails and rejects unknown roles", () => {
    expect(createShareSchema.parse({ email: " Bob@Example.com ", role: "viewer" })).toEqual({
      email: "bob@example.com",
      role: "viewer",
    });
    expect(createShareSchema.safeParse({ email: "bob@example.com", role: "owner" }).success).toBe(false);
    expect(createShareSchema.safeParse({ email: "not-an-email", role: "viewer" }).success).toBe(false);
  });
});
