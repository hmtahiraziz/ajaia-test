import { eq } from "drizzle-orm";
import { hashPassword } from "@/lib/auth/password";
import type { Db } from "./client";
import { documents, users } from "./schema";

/**
 * Demo accounts for reviewers. These are intentionally public: they are shown
 * on the login page and in the README so sharing can be tested end to end.
 */
export const DEMO_PASSWORD = "demo1234";

export const DEMO_USERS = [
  { id: "user_alice", name: "Alice Johnson", email: "alice@example.com" },
  { id: "user_bob", name: "Bob Martinez", email: "bob@example.com" },
  { id: "user_carol", name: "Carol Nguyen", email: "carol@example.com" },
] as const;

const WELCOME_DOCUMENT_ID = "doc_welcome";

const welcomeContent = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 1 },
      content: [{ type: "text", text: "Welcome to Ajaia Docs" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "This is a seeded document owned by Alice. Try " },
        { type: "text", marks: [{ type: "bold" }], text: "bold" },
        { type: "text", text: ", " },
        { type: "text", marks: [{ type: "italic" }], text: "italic" },
        { type: "text", text: " and " },
        { type: "text", marks: [{ type: "underline" }], text: "underline" },
        { type: "text", text: ", then refresh the page: changes save automatically." },
      ],
    },
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Things to try" }],
    },
    {
      type: "bulletList",
      content: [
        "Share this document with bob@example.com from the Share button.",
        "Sign in as Bob in a private window and find it under “Shared with me”.",
        "Upload a .txt, .md or .docx file from the dashboard to create a new document.",
      ].map((text) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      })),
    },
  ],
};

/** Inserts the demo users and one welcome document. Safe to run repeatedly. */
export async function seedDatabase(db: Db): Promise<void> {
  const now = new Date();
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  await db
    .insert(users)
    .values(DEMO_USERS.map((user) => ({ ...user, passwordHash, createdAt: now })))
    .onConflictDoNothing();

  const [existingWelcome] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.ownerId, DEMO_USERS[0].id))
    .limit(1);

  if (!existingWelcome) {
    await db
      .insert(documents)
      .values({
        id: WELCOME_DOCUMENT_ID,
        ownerId: DEMO_USERS[0].id,
        title: "Welcome to Ajaia Docs",
        content: welcomeContent,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }
}
