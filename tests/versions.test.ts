import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDocument, getDocument, updateDocument } from "@/lib/services/documents";
import { addShare } from "@/lib/services/shares";
import { listVersions, restoreVersion } from "@/lib/services/versions";
import {
  ALICE,
  BOB,
  createTestDb,
  insertTestUsers,
  paragraphDoc,
  type TestDb,
} from "./helpers";

let testDb: TestDb;

beforeAll(async () => {
  testDb = await createTestDb();
  await insertTestUsers(testDb.db);
});

afterAll(() => testDb.cleanup());

describe("version history", () => {
  it("snapshots the previous content once, not on every autosave", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });

    await updateDocument(db, ALICE, id, { content: paragraphDoc("edit 1") });
    await updateDocument(db, ALICE, id, { content: paragraphDoc("edit 2") });
    await updateDocument(db, ALICE, id, { content: paragraphDoc("edit 3") });

    const versions = await listVersions(db, ALICE, id);
    expect(versions).toHaveLength(1);
    expect(versions[0].createdByName).toBe("Alice");
  });

  it("does not snapshot an empty document or a title-only change", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE);

    await updateDocument(db, ALICE, id, { content: paragraphDoc("first words") });
    await updateDocument(db, ALICE, id, { title: "Renamed" });

    expect(await listVersions(db, ALICE, id)).toEqual([]);
  });

  it("restores an earlier version and keeps the replaced state recoverable", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });
    await updateDocument(db, ALICE, id, { content: paragraphDoc("rewritten") });
    const [original] = await listVersions(db, ALICE, id);

    await restoreVersion(db, ALICE, id, original.id);

    expect((await getDocument(db, ALICE, id)).content).toEqual(paragraphDoc("original"));
    // The "rewritten" state was snapshotted before being replaced.
    expect(await listVersions(db, ALICE, id)).toHaveLength(2);
  });

  it("keeps history away from viewers and from other documents", async () => {
    const { db } = testDb;
    const { id } = await createDocument(db, ALICE, { content: paragraphDoc("original") });
    await updateDocument(db, ALICE, id, { content: paragraphDoc("rewritten") });
    const [version] = await listVersions(db, ALICE, id);
    await addShare(db, ALICE, id, { email: "bob@example.com", role: "viewer" });
    const bobsOwn = await createDocument(db, BOB, { content: paragraphDoc("bob's") });

    await expect(listVersions(db, BOB, id)).rejects.toMatchObject({ status: 403 });
    await expect(restoreVersion(db, BOB, id, version.id)).rejects.toMatchObject({
      status: 403,
    });
    // A version id from Alice's document cannot be restored into Bob's document.
    await expect(
      restoreVersion(db, BOB, bobsOwn.id, version.id),
    ).rejects.toMatchObject({ status: 404 });
  });
});
