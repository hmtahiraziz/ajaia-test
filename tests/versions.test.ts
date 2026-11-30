import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { users } from "@/lib/db/schema";
import { createDocument, getDocument, renameDocument } from "@/lib/services/documents";
import { addShare } from "@/lib/services/shares";
import {
  getVersion,
  listVersions,
  MAX_VERSIONS_PER_DOCUMENT,
  prepareRestore,
  saveVersion,
} from "@/lib/services/versions";
import {
  ALICE,
  BOB,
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

/** A point in time `minutes` after now, for saves that happen "later". */
function later(minutes: number): Date {
  return new Date(Date.now() + minutes * 60_000);
}

/** The text of each saved version, newest first. */
async function versionTexts(id: string): Promise<string[]> {
  const { db } = testDb;
  const versions = await listVersions(db, ALICE, id);
  const details = await Promise.all(
    versions.map((version) => getVersion(db, ALICE, id, version.id)),
  );
  return details.map((detail) => detail.content.content?.[0]?.content?.[0]?.text ?? "");
}

describe("what gets kept as a version", () => {
  it("does not keep the first keystrokes of a new document", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);
    const client = await TestClient.open(db, ALICE, id);

    // Live sync saves every few characters while someone types.
    for (const text of ["He", "Hello", "Hello wor", "Hello world, my first paragraph."]) {
      client.setParagraph(text);
      await client.sync({ at: later(0.01) });
    }

    expect(await versionTexts(id)).toEqual([]);
  });

  it("keeps where a new document stood when editing resumes after a pause", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);
    const client = await TestClient.open(db, ALICE, id);

    client.setParagraph("Draft");
    await client.sync({ at: later(1) });
    client.setParagraph("Draft, first session");
    await client.sync({ at: later(1.1) });
    client.setParagraph("Draft, second session"); // back after a few minutes
    await client.sync({ at: later(4) });

    expect(await versionTexts(id)).toEqual(["Draft, first session"]);
  });

  it("keeps the original the first time an uploaded document is edited", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("as uploaded") });

    await writeParagraph(db, ALICE, id, "changed straight away", later(0.01));

    expect(await versionTexts(id)).toEqual(["as uploaded"]);
  });

  it("keeps a first version about a minute into editing a new document", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);
    const client = await TestClient.open(db, ALICE, id);
    const saveAt = async (text: string, minute: number) => {
      client.setParagraph(text);
      await client.sync({ at: later(minute) });
    };

    // Typing without a break, saved every 20 seconds or so.
    await saveAt("0:10", 0.17);
    await saveAt("0:30", 0.5);
    await saveAt("0:50", 0.83);
    expect(await versionTexts(id)).toEqual([]);

    await saveAt("1:15", 1.25); // over a minute since the first words
    await saveAt("1:35", 1.58);

    expect(await versionTexts(id)).toEqual(["0:50"]);
  });

  it("then checkpoints about every five minutes while editing continues", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });
    const client = await TestClient.open(db, ALICE, id);

    // Thirteen minutes of uninterrupted editing, one save every 30 seconds.
    for (let half = 1; half <= 26; half++) {
      client.setParagraph(`minute ${half / 2}`);
      await client.sync({ at: later(half / 2) });
    }

    // The original (first edit at 0.5), then a checkpoint every five minutes:
    // the save at 5.5 keeps "minute 5", the save at 10.5 keeps "minute 10".
    expect(await versionTexts(id)).toEqual(["minute 10", "minute 5", "original"]);
  });

  it("always keeps the state before a large deletion", async () => {
    const { db } = testDb;
    const longText = "A long paragraph that took a while to write. ".repeat(8);
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc(longText) });
    const client = await TestClient.open(db, ALICE, id);

    client.setParagraph(`${longText}And one more sentence.`);
    await client.sync({ at: later(1) }); // keeps the original
    client.setParagraph("oops"); // seconds later, almost everything is deleted
    await client.sync({ at: later(1.05) });

    expect(await versionTexts(id)).toEqual([
      `${longText}And one more sentence.`,
      longText,
    ]);
  });

  it("keeps only the newest versions", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("state 0") });
    const client = await TestClient.open(db, ALICE, id);

    const extra = 5;
    for (let n = 1; n <= MAX_VERSIONS_PER_DOCUMENT + extra; n++) {
      client.setParagraph(`state ${n}`);
      await client.sync({ at: later(n * 6) }); // every save is a new checkpoint
    }

    const texts = await versionTexts(id);
    expect(texts).toHaveLength(MAX_VERSIONS_PER_DOCUMENT);
    expect(texts[0]).toBe(`state ${MAX_VERSIONS_PER_DOCUMENT + extra - 1}`);
    expect(texts).not.toContain("state 0"); // the oldest ones were dropped
  });

  it("saves a version on request, as the document is right now", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);
    await writeParagraph(db, ALICE, id, "ten seconds of typing", later(0.2));
    expect(await versionTexts(id)).toEqual([]); // too early for an automatic one

    const saved = await saveVersion(db, ALICE, id);

    expect(saved).toMatchObject({ kind: "manual", createdByName: "Alice" });
    expect(await versionTexts(id)).toEqual(["ten seconds of typing"]);
    // Saving again with nothing changed would only add a duplicate.
    await expect(saveVersion(db, ALICE, id)).rejects.toMatchObject({ status: 409 });
  });

  it("refuses to save a version of an empty document, or for a viewer", async () => {
    const { db } = testDb;
    const empty = await createDocument(db, ALICE);
    const shared = await createDocument(db, ALICE, { content: paragraphDoc("text") });
    await addShare(db, ALICE, shared.id, { email: "bob@example.com", role: "viewer" });

    await expect(saveVersion(db, ALICE, empty.id)).rejects.toMatchObject({ status: 400 });
    await expect(saveVersion(db, BOB, shared.id)).rejects.toMatchObject({ status: 403 });
  });

  it("labels each version by how it came to exist", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });
    await writeParagraph(db, ALICE, id, "edited", later(0.1)); // automatic: keeps "original"
    await saveVersion(db, ALICE, id, later(0.2)); // manual: keeps "edited"
    await writeParagraph(db, ALICE, id, "edited again", later(0.3));
    const [, automatic] = await listVersions(db, ALICE, id);
    await prepareRestore(db, ALICE, id, automatic.id); // restore: keeps "edited again"

    const kinds = (await listVersions(db, ALICE, id)).map((version) => version.kind);
    expect(kinds).toContain("auto");
    expect(kinds).toContain("manual");
    expect(kinds).toContain("restore");
  });

  it("still saves the edit when recording history fails", async () => {
    const isolated = await createTestDb();
    try {
      const { db } = isolated;
      await db.insert(users).values({
        id: ALICE,
        name: "Alice",
        email: "alice@example.com",
        passwordHash: "not-used",
        createdAt: new Date(),
      });
      const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });
      await db.run(sql`DROP TABLE document_versions`);
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});

      await writeParagraph(db, ALICE, id, "edited");

      expect((await getDocument(db, ALICE, id)).content).toEqual(paragraphDoc("edited"));
      expect(logged).toHaveBeenCalled();
      logged.mockRestore();
    } finally {
      isolated.cleanup();
    }
  });
});

describe("a version when typing stops", () => {
  it("keeps the document 30 seconds after the last edit", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);
    const client = await TestClient.open(db, ALICE, id);
    client.setParagraph("A first thought");
    await client.sync({ at: later(1) });

    // The editor reports that its user has been idle for 30 seconds.
    await client.sync({ checkpoint: true, at: later(1.55) });

    const versions = await listVersions(db, ALICE, id);
    expect(versions.map((version) => version.kind)).toEqual(["pause"]);
    expect(await versionTexts(id)).toEqual(["A first thought"]);
  });

  it("adds nothing when the newest version already has this content", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);
    const client = await TestClient.open(db, ALICE, id);
    client.setParagraph("Unchanged");
    await client.sync({ at: later(1) });
    await client.sync({ checkpoint: true, at: later(2) });

    await client.sync({ checkpoint: true, at: later(3) }); // asked again, nothing new
    client.setParagraph("Changed later");
    await client.sync({ at: later(10) }); // resuming must not re-keep "Unchanged"

    expect(await versionTexts(id)).toEqual(["Unchanged"]);
  });

  it("waits while a collaborator is still typing", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "editor" });
    const alice = await TestClient.open(db, ALICE, id);
    const bob = await TestClient.open(db, BOB, id);

    alice.setParagraph("from alice");
    await alice.sync({ at: later(1) });
    await bob.sync({ at: later(1.3) });
    bob.appendParagraph("from bob");
    await bob.sync({ at: later(1.4) }); // Bob typed 24 seconds after Alice

    await alice.sync({ checkpoint: true, at: later(1.55) }); // Alice idle 33s, Bob only 9s
    expect(await listVersions(db, ALICE, id)).toEqual([]);

    await bob.sync({ checkpoint: true, at: later(1.95) }); // now Bob has stopped too
    const [version] = await listVersions(db, ALICE, id);
    const detail = await getVersion(db, ALICE, id, version.id);
    expect(version).toMatchObject({ kind: "pause", createdByName: "Bob" });
    expect(detail.content.content).toHaveLength(2); // both people's text
  });

  it("ignores the request from a viewer and for an empty document", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("shared") });
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "viewer" });
    const viewer = await TestClient.open(db, BOB, id);
    const empty = await createDocument(db, ALICE);
    const owner = await TestClient.open(db, ALICE, empty.id);

    await viewer.sync({ checkpoint: true, at: later(5) });
    await owner.sync({ checkpoint: true, at: later(5) });

    expect(await listVersions(db, ALICE, id)).toEqual([]);
    expect(await listVersions(db, ALICE, empty.id)).toEqual([]);
  });
});

describe("version history", () => {
  it("snapshots the previous content once, not on every autosave", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });

    await writeParagraph(db, ALICE, id, "edit 1");
    await writeParagraph(db, ALICE, id, "edit 2");
    await writeParagraph(db, ALICE, id, "edit 3");

    const versions = await listVersions(db, ALICE, id);
    expect(versions).toHaveLength(1);
    expect(versions[0].createdByName).toBe("Alice");
  });

  it("does not snapshot an empty document or a title-only change", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);

    await writeParagraph(db, ALICE, id, "first words");
    await renameDocument(db, ALICE, id, "Renamed");

    expect(await listVersions(db, ALICE, id)).toEqual([]);
  });

  it("restores an earlier version and keeps the replaced state recoverable", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });
    await writeParagraph(db, ALICE, id, "rewritten");
    const [original] = await listVersions(db, ALICE, id);

    // Restoring is two steps: the server keeps the current state and hands
    // back the old content, then the editor applies it as a normal edit.
    const toRestore = await prepareRestore(db, ALICE, id, original.id);
    expect(toRestore.content).toEqual(paragraphDoc("original"));
    expect(await listVersions(db, ALICE, id)).toHaveLength(2);

    await writeParagraph(db, ALICE, id, "original");
    expect((await getDocument(db, ALICE, id)).content).toEqual(paragraphDoc("original"));
    // Applying the restore must not add a duplicate of the state just saved.
    expect(await listVersions(db, ALICE, id)).toHaveLength(2);
  });

  it("keeps history away from viewers and from other documents", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });
    await writeParagraph(db, ALICE, id, "rewritten");
    const [version] = await listVersions(db, ALICE, id);
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "viewer" });
    const bobsOwn = await createDocument(db, BOB, { content: paragraphDoc("bob's") });

    await expect(listVersions(db, BOB, id)).rejects.toMatchObject({ status: 403 });
    await expect(prepareRestore(db, BOB, id, version.id)).rejects.toMatchObject({
      status: 403,
    });
    // A version id from Alice's document cannot be restored into Bob's document.
    await expect(
      prepareRestore(db, BOB, bobsOwn.id, version.id),
    ).rejects.toMatchObject({ status: 404 });
  });
});
