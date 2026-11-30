import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  renameDocument,
} from "@/lib/services/documents";
import {
  addShare,
  listShares,
  removeShare,
  updateShareRole,
} from "@/lib/services/shares";
import {
  ALICE,
  BOB,
  CAROL,
  createTestDb,
  insertTestUsers,
  paragraphDoc,
  TestClient,
  writeParagraph,
  type TestDb,
} from "./helpers";

let testDb: TestDb;

beforeAll(async () => {
  testDb = await createTestDb();
  await insertTestUsers(testDb.db);
});

afterAll(() => testDb.cleanup());

async function aliceDocument(title = "Roadmap") {
  return createDocument(testDb.db, ALICE, { title, content: paragraphDoc("v1") });
}

describe("document ownership", () => {
  it("lets the owner rename and edit", async () => {
    const { db } = testDb;
    const { id } = await aliceDocument();

    await renameDocument(db, ALICE, id, "Roadmap 2026");
    await writeParagraph(db, ALICE, id, "edited");
    const reopened = await getDocument(db, ALICE, id);

    expect(reopened.title).toBe("Roadmap 2026");
    expect(reopened.content).toEqual(paragraphDoc("edited"));
    expect(reopened.role).toBe("owner");
  });

  it("keeps formatting exactly when a document is opened in the editor", async () => {
    const { db } = testDb;
    const formatted = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Plan" }] },
        {
          type: "paragraph",
          content: [{ type: "text", marks: [{ type: "bold" }], text: "Ship it" }],
        },
      ],
    };
    const { id } = await createDocument(db, ALICE, { content: formatted });

    // Opening converts the stored JSON into the live-editing state; reading
    // it back must give the same document.
    const client = await TestClient.open(db, ALICE, id);

    expect(client.content()).toEqual(formatted);
    expect((await getDocument(db, ALICE, id)).content).toEqual(formatted);
  });

  it("hides a document from users it has not been shared with", async () => {
    const { db } = testDb;
    const { id } = await aliceDocument("Private notes");

    // 404 rather than 403: the API must not confirm the document exists.
    await expect(getDocument(db, BOB, id)).rejects.toMatchObject({ status: 404 });
    await expect(renameDocument(db, BOB, id, "Hijacked")).rejects.toMatchObject({
      status: 404,
    });
    await expect(writeParagraph(db, BOB, id, "hijacked")).rejects.toMatchObject({
      status: 404,
    });
    await expect(deleteDocument(db, BOB, id)).rejects.toMatchObject({ status: 404 });

    const bobsList = await listDocuments(db, BOB);
    expect(bobsList.shared.map((doc) => doc.id)).not.toContain(id);
  });
});

describe("sharing", () => {
  it("gives a viewer read-only access", async () => {
    const { db } = testDb;
    const { id } = await aliceDocument("Viewer doc");
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "viewer" });

    const asBob = await getDocument(db, BOB, id);
    expect(asBob.role).toBe("viewer");
    expect(asBob.owner.name).toBe("Alice");

    await expect(writeParagraph(db, BOB, id, "edited by bob")).rejects.toMatchObject({
      status: 403,
    });
    await expect(renameDocument(db, BOB, id, "Renamed by bob")).rejects.toMatchObject({
      status: 403,
    });
    expect((await getDocument(db, ALICE, id)).content).toEqual(paragraphDoc("v1"));
  });

  it("lets an editor change content but not share or delete", async () => {
    const { db } = testDb;
    const { id } = await aliceDocument("Editor doc");
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "editor" });

    await writeParagraph(db, BOB, id, "edited by bob");
    expect((await getDocument(db, ALICE, id)).content).toEqual(
      paragraphDoc("edited by bob"),
    );

    await expect(
      addShare(db, BOB, id, { email: "carol@example.com", role: "editor" }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(listShares(db, BOB, id)).rejects.toMatchObject({ status: 403 });
    await expect(deleteDocument(db, BOB, id)).rejects.toMatchObject({ status: 403 });
  });

  it("separates owned documents from documents shared with the user", async () => {
    const { db } = testDb;
    const shared = await aliceDocument("Shared with Carol");
    const carolsOwn = await createDocument(db, CAROL, { title: "Carol's doc" });
    await addShare(db, ALICE, shared.id, { email: "carol@example.com", role: "editor" });

    const list = await listDocuments(db, CAROL);

    expect(list.owned.map((doc) => doc.id)).toEqual([carolsOwn.id]);
    expect(list.shared).toEqual([
      expect.objectContaining({ id: shared.id, role: "editor", ownerName: "Alice" }),
    ]);
  });

  it("applies role changes and revocation immediately", async () => {
    const { db } = testDb;
    const { id } = await aliceDocument("Changing access");
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "viewer" });

    await updateShareRole(db, ALICE, id, BOB, "editor");
    await renameDocument(db, BOB, id, "Bob can edit now");

    await removeShare(db, ALICE, id, BOB);
    await expect(getDocument(db, BOB, id)).rejects.toMatchObject({ status: 404 });
    expect(await listShares(db, ALICE, id)).toEqual([]);
  });

  it("rejects unknown users, the owner themself and duplicate shares", async () => {
    const { db } = testDb;
    const { id } = await aliceDocument("Validation");

    await expect(
      addShare(db, ALICE, id, { email: "nobody@example.com", role: "viewer" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      addShare(db, ALICE, id, { email: "alice@example.com", role: "viewer" }),
    ).rejects.toMatchObject({ status: 400 });

    await addShare(db, ALICE, id, { email: "Bob@Example.com", role: "viewer" });
    await expect(
      addShare(db, ALICE, id, { email: "bob@example.com", role: "editor" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("removes shares when the owner deletes the document", async () => {
    const { db } = testDb;
    const { id } = await aliceDocument("To delete");
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "editor" });

    await deleteDocument(db, ALICE, id);

    await expect(getDocument(db, ALICE, id)).rejects.toMatchObject({ status: 404 });
    const bobsList = await listDocuments(db, BOB);
    expect(bobsList.shared.map((doc) => doc.id)).not.toContain(id);
  });
});
