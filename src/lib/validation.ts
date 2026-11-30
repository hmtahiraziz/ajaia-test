import type { JSONContent } from "@tiptap/core";
import { z } from "zod";
import { SHARE_ROLES } from "@/lib/db/schema";
import { isValidDocumentContent } from "@/lib/editor/extensions";
import {
  CONTENT_MAX_BYTES,
  DEFAULT_TITLE,
  TITLE_MAX_LENGTH,
} from "@/lib/validation-limits";

export { CONTENT_MAX_BYTES, DEFAULT_TITLE, TITLE_MAX_LENGTH };

export const titleSchema = z
  .string({ error: "Title must be text." })
  .trim()
  .min(1, "Title can't be empty.")
  .max(TITLE_MAX_LENGTH, `Title can be at most ${TITLE_MAX_LENGTH} characters.`);

export const contentSchema = z
  .custom<JSONContent>(
    (value) => typeof value === "object" && value !== null,
    "Document content must be an object.",
  )
  .refine(
    (value) => Buffer.byteLength(JSON.stringify(value), "utf8") <= CONTENT_MAX_BYTES,
    "This document is too large to save (limit is 1 MB of content).",
  )
  .refine(
    (value) => isValidDocumentContent(value),
    "Document content has an unsupported structure.",
  );

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter your email."),
  password: z.string().min(1, "Enter your password."),
});

export const createDocumentSchema = z.object({
  title: titleSchema.optional(),
  content: contentSchema.optional(),
});

export const updateDocumentSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
  })
  .refine(
    (value) => value.title !== undefined || value.content !== undefined,
    "Nothing to update: send a title, content, or both.",
  );

export const shareRoleSchema = z.enum(SHARE_ROLES, {
  error: "Role must be “viewer” or “editor”.",
});

export const createShareSchema = z.object({
  email: z
    .string({ error: "Enter an email address." })
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address.")),
  role: shareRoleSchema,
});

export const updateShareSchema = z.object({ role: shareRoleSchema });

export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type CreateShareInput = z.infer<typeof createShareSchema>;
