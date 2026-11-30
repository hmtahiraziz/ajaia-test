import type { JSONContent } from "@tiptap/core";
import { z } from "zod";
import { base64ToBytes } from "@/lib/base64";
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

export const renameDocumentSchema = z.object({ title: titleSchema });

/** Generous cap for one sync request; the content itself is limited to 1 MB. */
const SYNC_BASE64_MAX_LENGTH = 3_000_000;

const base64Bytes = z
  .string({ error: "Expected base64 data." })
  .max(SYNC_BASE64_MAX_LENGTH, "This change is too large to save in one request.")
  .transform((value, context) => {
    try {
      return base64ToBytes(value);
    } catch {
      context.addIssue({ code: "custom", message: "Expected base64 data." });
      return z.NEVER;
    }
  });

export const syncSchema = z.object({
  update: base64Bytes.optional(),
  stateVector: base64Bytes,
  title: titleSchema.optional(),
  revision: z.number().int().nonnegative().optional(),
  presence: z.boolean().optional(),
  checkpoint: z.boolean().optional(),
  leave: z.boolean().optional(),
});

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
export type CreateShareInput = z.infer<typeof createShareSchema>;
