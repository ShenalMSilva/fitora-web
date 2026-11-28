import Database from "better-sqlite3";
import { InputError } from "./http";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { products, type Product } from "./catalogue";
import { womenswearProducts } from "./womenswear-catalogue";

export const root = path.resolve(/*turbopackIgnore: true*/ process.env.FITORA_DATA_DIR || "data");
export const publicRoot = path.resolve("public");
let database: Database.Database | undefined;
const fittingProfile = new AsyncLocalStorage<number>();
export function withProfileScope<T>(profileId: number, callback: () => T): T {
  return fittingProfile.run(profileId, callback);
}
export function currentProfileId() { return fittingProfile.getStore() ?? 1; }

export function migrateLegacyPrivateFittingBases(connection: Database.Database) {
  connection.exec(`CREATE TABLE IF NOT EXISTS FitoraSchemaMigration (
    key TEXT PRIMARY KEY, appliedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const migrationKey = "private-fitting-base-profile-scope-v1";
  if (connection.prepare("SELECT 1 FROM FitoraSchemaMigration WHERE key=?").get(migrationKey)) return;
  connection.transaction(() => {
    connection.prepare(`INSERT OR IGNORE INTO PrivateFittingBaseByProfile(profileId,photoVersion,status,image,revision,createdAt)
      SELECT 1,photoVersion,status,image,revision,createdAt FROM PrivateFittingBase`).run();
    connection.prepare("INSERT OR IGNORE INTO FitoraSchemaMigration(key) VALUES (?)").run(migrationKey);
  }).immediate();
}

export function db() {
  if (database) return database;
  mkdirSync(path.join(root, "media"), { recursive: true });
  const connection = new Database(path.join(root, "fitora.sqlite"));
  connection.pragma("journal_mode = WAL");
  connection.pragma("secure_delete = ON");
  connection.exec(`
    CREATE TABLE IF NOT EXISTS UserProfile (
      id INTEGER PRIMARY KEY, heightCm REAL, chestCm REAL, waistCm REAL, hipCm REAL, shoulderCm REAL, inseamCm REAL,
      originalPhotoPath TEXT, normalizedPhotoPath TEXT, maskPath TEXT, draftPath TEXT,
      maskNote TEXT, photoVersion INTEGER NOT NULL DEFAULT 0, maskVersion INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP, updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    );
    INSERT OR IGNORE INTO UserProfile (id) VALUES (1);
    CREATE TABLE IF NOT EXISTS Product (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, price INTEGER NOT NULL,
      category TEXT NOT NULL, imagePath TEXT NOT NULL, sizes TEXT NOT NULL, sizeChart TEXT NOT NULL,
      tryOn INTEGER NOT NULL, createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS TryOnResult (
      id TEXT PRIMARY KEY, profileId INTEGER NOT NULL REFERENCES UserProfile(id),
      productId TEXT NOT NULL REFERENCES Product(id), model TEXT NOT NULL, inputHash TEXT NOT NULL,
      photoVersion INTEGER NOT NULL, maskVersion INTEGER NOT NULL, generatedImagePath TEXT,
      finalImagePath TEXT, status TEXT NOT NULL, errorMessage TEXT, usage TEXT,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP, submitted INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS tryon_lookup ON TryOnResult(inputHash, status);
    CREATE TABLE IF NOT EXISTS FittingBase (
      id TEXT PRIMARY KEY, profileId INTEGER NOT NULL DEFAULT 1 REFERENCES UserProfile(id), photoVersion INTEGER NOT NULL, maskVersion INTEGER NOT NULL,
      status TEXT NOT NULL, imagePath TEXT, createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  const columns = connection.pragma("table_info(UserProfile)") as { name: string }[];
  for (const name of ["maskMode", "draftMode"]) {
    if (!columns.some(column => column.name === name)) {
      connection.exec(`ALTER TABLE UserProfile ADD COLUMN ${name} TEXT NOT NULL DEFAULT 'clothing'`);
    }
  }
  const tryOnColumns=connection.pragma("table_info(TryOnResult)") as {name:string}[];
  if(!tryOnColumns.some(column=>column.name==="cacheHits"))connection.exec("ALTER TABLE TryOnResult ADD COLUMN cacheHits INTEGER NOT NULL DEFAULT 0 CHECK(cacheHits>=0)");
  if (!tryOnColumns.some(column => column.name === "downloadDigest")) {
    connection.exec("ALTER TABLE TryOnResult ADD COLUMN downloadDigest TEXT");
  }
  const baseColumns = connection.pragma("table_info(FittingBase)") as { name: string }[];
  if (!baseColumns.some(column => column.name === "profileId")) connection.exec("ALTER TABLE FittingBase ADD COLUMN profileId INTEGER NOT NULL DEFAULT 1 REFERENCES UserProfile(id)");
  connection.exec("CREATE INDEX IF NOT EXISTS fitting_base_profile ON FittingBase(profileId,photoVersion,maskVersion,status)");
  connection.exec(`CREATE TABLE IF NOT EXISTS PrivateFittingBase (
    photoVersion INTEGER PRIMARY KEY, status TEXT NOT NULL, image BLOB, revision TEXT,
    createdAt TEXT DEFAULT CURRENT_TIMESTAMP
  )`);
  connection.exec(`CREATE TABLE IF NOT EXISTS PrivateFittingBaseByProfile (
    profileId INTEGER NOT NULL REFERENCES UserProfile(id), photoVersion INTEGER NOT NULL, status TEXT NOT NULL,
    image BLOB, revision TEXT, createdAt TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(profileId,photoVersion)
  )`);
  migrateLegacyPrivateFittingBases(connection);
  database = connection;
  seed();
  return connection;
}

export function seed() {
  const connection = db();
  const put = connection.prepare(`INSERT INTO Product
    (id,name,description,price,category,imagePath,sizes,sizeChart,tryOn)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`);
  connection.transaction(() => {
    for (const [id, name, description, category, price] of products) {
      const image = `/src/${id}.webp`;
      if (!existsSync(path.join(publicRoot, image))) continue;
      const sizes = ["S", "M", "L", "XL"];
      const chart = sizes.map((label, index) =>
        ({ label, chest: 94 + 8 * index, waist: 78 + 8 * index }));
      put.run(id, name, description, price, category, image, JSON.stringify(sizes),
        JSON.stringify(chart), 1);
    }
    for (const item of womenswearProducts) {
      if (!existsSync(path.join(publicRoot, item.imagePath))) continue;
      put.run(item.id, item.name, item.color, item.price, item.category, item.imagePath,
        JSON.stringify(item.sizes), JSON.stringify(item.sizeChart), item.tryOn ? 1 : 0);
    }
  })();
}
export type MaskMode = "face" | "clothing";
type ProductRow = Omit<Product, "sizes" | "sizeChart" | "tryOn"> & { sizes: string; sizeChart: string; tryOn: number };
function mapProduct(row: ProductRow): Product {
  return { ...row, sizes: JSON.parse(row.sizes), sizeChart: JSON.parse(row.sizeChart), tryOn: !!row.tryOn };
}
export function catalogue() {
  return (db().prepare("SELECT * FROM Product ORDER BY rowid").all() as ProductRow[]).map(mapProduct);
}
export function product(id: string) {
  const row = db().prepare("SELECT * FROM Product WHERE id=?").get(id) as ProductRow | undefined;
  return row && mapProduct(row);
}
export type ProfileRow = {
  id: number; ownerUserId?: string | null;
  heightCm: number | null; chestCm: number | null; waistCm: number | null;
  shoulderCm?: number | null; hipCm?: number | null; inseamCm?: number | null;
  originalPhotoPath: string | null; normalizedPhotoPath: string | null;
  maskPath: string | null; draftPath: string | null; maskNote: string | null;
  maskMode: MaskMode; draftMode: MaskMode;
  photoVersion: number; maskVersion: number;
};
export function profile() {
  return db().prepare("SELECT * FROM UserProfile WHERE id=?").get(currentProfileId()) as ProfileRow;
}
export function currentBase(p = profile()) {
  return db().prepare(`SELECT id,imagePath FROM FittingBase
    WHERE profileId=? AND photoVersion=? AND maskVersion=? AND status='success'`)
    .get(currentProfileId(), p.photoVersion, p.maskVersion) as { id: string; imagePath: string } | undefined;
}

export function invalidateBases(profileId = currentProfileId()) {
  const files = db().prepare("SELECT imagePath FROM FittingBase WHERE profileId=? AND imagePath IS NOT NULL").all(profileId) as
    { imagePath: string }[];
  db().prepare("UPDATE FittingBase SET status='invalidated',imagePath=NULL WHERE profileId=? AND status IN ('running','success')").run(profileId);
  return files.map(row => row.imagePath);
}

// Call inside the transaction that reserves a paid attempt.
export function ensureGenerationAvailable() {
  const connection = db();
  const profileId = currentProfileId();
  connection.exec(`
    UPDATE TryOnResult SET status='failed',errorMessage='The previous preview was interrupted.'
      WHERE profileId=${profileId} AND status='running' AND createdAt < datetime('now','-10 minutes');
    UPDATE FittingBase SET status='failed' WHERE profileId=${profileId} AND status='running' AND createdAt < datetime('now','-10 minutes');
    UPDATE PrivateFittingBaseByProfile SET status='failed' WHERE profileId=${profileId} AND status='running' AND createdAt < datetime('now','-10 minutes');
  `);
  const hasSettings=!!connection.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='StoreSiteSetting'").get();
  const setting=hasSettings?connection.prepare("SELECT value FROM StoreSiteSetting WHERE name='aiDailyLimitPerCustomer'").get() as {value:string}|undefined:undefined;
  const dailyLimit=setting&&/^\d{1,3}$/.test(setting.value)?Math.min(100,Number(setting.value)):0;
  if(dailyLimit>0){
    const attempts=(connection.prepare("SELECT count(*) AS count FROM TryOnResult WHERE profileId=? AND date(createdAt)=date('now')").get(profileId) as {count:number}).count;
    if(attempts>=dailyLimit)throw new InputError("Your daily virtual try-on limit has been reached. Try again tomorrow.",429);
  }
  const { busy } = connection.prepare(`SELECT
    EXISTS(SELECT 1 FROM TryOnResult WHERE profileId=? AND status='running') OR
    EXISTS(SELECT 1 FROM FittingBase WHERE profileId=? AND status='running') OR
    EXISTS(SELECT 1 FROM PrivateFittingBaseByProfile WHERE profileId=? AND status='running') AS busy`).get(profileId,profileId,profileId) as { busy: number };
  if (busy) throw new InputError("A fitting image is already being generated. Wait for it to finish.", 409);
}

export function profileView(p = profile()) {
  const privateBaseReady = Boolean(db().prepare("SELECT 1 FROM PrivateFittingBaseByProfile WHERE profileId=? AND photoVersion=? AND status='ready'").get(currentProfileId(),p.photoVersion));
  return {
    heightCm: p.heightCm, chestCm: p.chestCm, waistCm: p.waistCm,
    shoulderCm: p.shoulderCm, hipCm: p.hipCm, inseamCm: p.inseamCm,
    photoVersion: p.photoVersion, maskVersion: p.maskVersion,
    photoUrl: p.normalizedPhotoPath && `/api/profile/photo?v=${p.photoVersion}`,
    maskUrl: p.maskPath && `/api/profile/mask?p=${p.photoVersion}&v=${p.maskVersion}`,
    draftUrl: p.draftPath && `/api/profile/mask?draft=1&p=${p.photoVersion}&file=${p.draftPath}`,
    maskNote: p.maskNote,
    maskMode: p.maskMode, draftMode: p.draftMode,
    ready: Boolean(p.normalizedPhotoPath && privateBaseReady),
  };
}
