import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { migrateLegacyPrivateFittingBases } from "../src/lib/db";

test("legacy private fitting references migrate once and deleted scoped rows stay deleted", () => {
  const database = new Database(":memory:");
  try {
    database.exec(`CREATE TABLE PrivateFittingBase (
      photoVersion INTEGER PRIMARY KEY, status TEXT NOT NULL, image BLOB, revision TEXT, createdAt TEXT
    );
    CREATE TABLE PrivateFittingBaseByProfile (
      profileId INTEGER NOT NULL, photoVersion INTEGER NOT NULL, status TEXT NOT NULL,
      image BLOB, revision TEXT, createdAt TEXT, PRIMARY KEY(profileId,photoVersion)
    );
    INSERT INTO PrivateFittingBase(photoVersion,status,image,revision,createdAt)
      VALUES (7,'ready',X'010203','legacy','2026-01-01');`);

    migrateLegacyPrivateFittingBases(database);
    const migrated = database.prepare("SELECT profileId,photoVersion,status,image,revision FROM PrivateFittingBaseByProfile").get() as
      { profileId: number; photoVersion: number; status: string; image: Buffer; revision: string };
    assert.equal(migrated.profileId, 1);
    assert.equal(migrated.photoVersion, 7);
    assert.equal(migrated.status, "ready");
    assert.deepEqual(migrated.image, Buffer.from([1, 2, 3]));
    assert.equal(migrated.revision, "legacy");

    database.prepare("DELETE FROM PrivateFittingBaseByProfile WHERE profileId=1 AND photoVersion=7").run();
    migrateLegacyPrivateFittingBases(database);
    assert.equal((database.prepare("SELECT COUNT(*) AS count FROM PrivateFittingBaseByProfile").get() as { count: number }).count, 0);
    assert.equal((database.prepare("SELECT COUNT(*) AS count FROM PrivateFittingBase").get() as { count: number }).count, 1);
  } finally {
    database.close();
  }
});
