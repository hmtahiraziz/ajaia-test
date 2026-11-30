import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createDocument, getDocument, renameDocument } from "@/lib/services/documents";
import { addShare } from "@/lib/services/shares";
import { openDocumentForEditing, syncDocument } from "@/lib/services/sync";
import {
  ALICE,
  BOB,
  CAROL,
  createTestDb,
  insertTestUsers,
  paragraphDoc,
  TestClient,
  type TestDb,
} from "./helpers";

let testDb: TestDb;

beforeAll(async () => {
  testDb = await createTestDb();
  await insertTestUsers(testDb.db);
});

afterAll(() => testDb.cleanup());

/** A document owned by Alice and shared with Bob as editor. */
async function sharedDocument(text = "start") {
  const { db } = testDb;
  const { id } = await createDocument(db, ALICE, { content: paragraphDoc(text) });
  await addShare(db, ALICE, id, { email: "bob@example.com", role: "editor" });
  return id;
}

describe("live sync", () => {
  it("delivers one editor's changes to another without a reload", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);
    const bob = await TestClient.open(db, BOB, id);

    bob.appendParagraph("typed by bob");
    await bob.sync();
    await alice.sync(); // Alice's next poll

    expect(alice.texts()).toEqual(["start", "typed by bob"]);
  });

  it("merges edits made at the same time instead of overwriting either", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);
    const bob = await TestClient.open(db, BOB, id);

    // Both edit before either has seen the other's change.
    alice.appendParagraph("from alice");
    bob.appendParagraph("from bob");
    await alice.sync();
    await bob.sync();
    await alice.sync();

    expect(alice.texts()).toEqual(bob.texts());
    expect(alice.texts()).toHaveLength(3);
    expect(alice.texts()).toEqual(expect.arrayContaining(["start", "from alice", "from bob"]));
    // The stored JSON snapshot (used for lists, export, history) matches.
    expect((await getDocument(db, ALICE, id)).content).toEqual(alice.content());
  });

  it("is safe to retry: sending the same edit twice does not duplicate it", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);
    alice.appendParagraph("once");
    const update = alice.pendingUpdate();
    const stateVector = Y.encodeStateVector(alice.ydoc);

    await syncDocument(db, ALICE, id, { update, stateVector });
    await syncDocument(db, ALICE, id, { update, stateVector }); // e.g. a retried request

    const fresh = await TestClient.open(db, BOB, id);
    expect(fresh.texts()).toEqual(["start", "once"]);
  });

  it("creates the shared state once, without counting it as an edit", async () => {
    const { db } = testDb;
    const { id, updatedAt } = await createDocument(db, ALICE, {
      content: paragraphDoc("imported"),
    });

    const first = await openDocumentForEditing(db, ALICE, id);
    const second = await openDocumentForEditing(db, ALICE, id);

    expect(second.revision).toBe(first.revision);
    expect(second.ydocState).toBe(first.ydocState);
    expect(second.updatedAt).toBe(updatedAt);
  });

  it("answers an up-to-date poll with nothing to apply", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);

    const result = await alice.sync();

    expect(result.update).toBeNull();
    expect(result.role).toBe("owner");
  });

  it("lets viewers follow along but never write", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    await addShare(db, ALICE, id, { email: "carol@example.com", role: "viewer" });
    const alice = await TestClient.open(db, ALICE, id);
    const carol = await TestClient.open(db, CAROL, id);

    alice.appendParagraph("visible to carol");
    await alice.sync();
    const pulled = await carol.sync();
    expect(pulled.role).toBe("viewer");
    expect(carol.texts()).toEqual(["start", "visible to carol"]);

    carol.appendParagraph("carol tries to write");
    await expect(carol.sync()).rejects.toMatchObject({ status: 403 });
    await expect(
      syncDocument(db, CAROL, id, {
        stateVector: Y.encodeStateVector(carol.ydoc),
        title: "Renamed by a viewer",
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect((await getDocument(db, ALICE, id)).title).not.toBe("Renamed by a viewer");
    const check = await TestClient.open(db, ALICE, id);
    expect(check.texts()).toEqual(["start", "visible to carol"]);
  });

  it("refuses to sync a document the user has no access to", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("private") });

    await expect(
      syncDocument(db, BOB, id, { stateVector: Y.encodeStateVector(new Y.Doc()) }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("rejects edits that would store unsupported content", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);

    alice.appendElement("iframe");

    await expect(alice.sync()).rejects.toMatchObject({ status: 400 });
    expect((await getDocument(db, ALICE, id)).content).toEqual(paragraphDoc("start"));
  });

  it("carries title changes to other open editors", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);
    const bob = await TestClient.open(db, BOB, id);

    await alice.sync({ title: "Renamed in the editor" });
    await bob.sync();
    expect(bob.title).toBe("Renamed in the editor");

    await renameDocument(db, ALICE, id, "Renamed from the dashboard");
    await bob.sync();
    expect(bob.title).toBe("Renamed from the dashboard");
  });

  it("reports who else has the document open", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);
    const bob = await TestClient.open(db, BOB, id);

    const aliceFirst = await alice.sync({ presence: true });
    const bobSees = await bob.sync({ presence: true });
    const aliceSees = await alice.sync({ presence: true });

    expect(aliceFirst.collaborators).toEqual([]);
    expect(bobSees.collaborators).toEqual([{ id: ALICE, name: "Alice" }]);
    expect(aliceSees.collaborators).toEqual([{ id: BOB, name: "Bob" }]);
  });

  it("stops showing someone as soon as they close the document", async () => {
    const { db } = testDb;
    const id = await sharedDocument();
    const alice = await TestClient.open(db, ALICE, id);
    const bob = await TestClient.open(db, BOB, id);
    await bob.sync({ presence: true });
    expect((await alice.sync({ presence: true })).collaborators).toHaveLength(1);

    // What the editor sends when Bob closes the tab or navigates away.
    await syncDocument(db, BOB, id, {
      leave: true,
      stateVector: Y.encodeStateVector(new Y.Doc()),
    });

    expect((await alice.sync({ presence: true })).collaborators).toEqual([]);
  });
});
