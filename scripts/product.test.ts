import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dataRoot = mkdtempSync(path.join(os.tmpdir(), "fitora-product-test-"));
process.env.FITORA_DATA_DIR = dataRoot;
process.env.FITORA_ADMIN_EMAIL = "catalogue-admin@example.test";
process.env.FITORA_ADMIN_PASSWORD = "catalogue-admin-password";
let store!: typeof import("../src/lib/store");
let products!: typeof import("../src/lib/product-service");
let database!: typeof import("../src/lib/db");
let admin!: import("../src/lib/store").StoreUser;

before(async () => {
  store = await import("../src/lib/store"); products = await import("../src/lib/product-service"); database = await import("../src/lib/db");
  store.storeDb(); await store.createAdminUserFromEnvironment();
  admin = database.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?").get("catalogue-admin@example.test") as import("../src/lib/store").StoreUser;
});
after(() => { database.db().close(); delete process.env.FITORA_DATA_DIR; delete process.env.FITORA_ADMIN_EMAIL; delete process.env.FITORA_ADMIN_PASSWORD; rmSync(dataRoot, { recursive: true, force: true }); });

test("admin product lifecycle preserves drafts, variants, publication and archive visibility", () => {
  const created = products.createProduct({ id: "catalogue-test-tee", name: "Catalogue Test Tee", description: "Cloud White", category: "T-shirts",
    subcategory: "Essentials", gender: "Men", collection: "Core", brand: "FITORA", material: "Cotton", fitType: "Regular", imagePath: "/src/oversized-tee.webp",
    price: 5000, sizes: ["S", "M"], sizeChart: [{ label: "S", chest: 92, waist: 76 }, { label: "M", chest: 100, waist: 84 }], published: false,
    variants: [{ sku: "CAT-TEE-S-WHITE", size: "S", color: "White", price: 5000 }, { sku: "CAT-TEE-M-WHITE", size: "M", color: "White", price: 5200 }] });
  assert.equal(created.published, false); assert.equal(created.variants.length, 2); assert.equal(store.productsForShop().some(item => item.id === created.id), false);

  const updated = products.updateProduct(created.id, { published: true, featured: true, discountPrice: 4700,
    variants: created.variants.map(variant => ({ id: variant.id, sku: variant.sku, size: variant.size, color: variant.color, price: variant.price, compareAtPrice: 6000 })) });
  assert.equal(updated.published, true); assert.equal(updated.featured, true); assert.equal(updated.discountPrice, 4700);
  assert.equal(store.productsForShop().find(item => item.id === created.id)?.variants.length, 2);
  assert.equal(store.searchProducts({ query: "CAT-TEE-M-WHITE" }).products[0].id, created.id);
  assert.equal(store.searchProducts({ size: "M", color: "White", brand: "FITORA", minPrice: 4500, maxPrice: 5500 }).products.some(item => item.id === created.id), true);

  database.db().prepare("UPDATE StoreProductMeta SET published=0 WHERE productId=?").run(created.id);
  assert.equal(store.productsForShop().some(item => item.id === created.id), false);
  database.db().prepare("UPDATE StoreProductMeta SET published=1 WHERE productId=?").run(created.id);
  const duplicate = products.duplicateProduct(created.id);
  assert.equal(duplicate.published, false); assert.equal(duplicate.variants.every(variant => variant.onHand === 0), true);
  products.updateProduct(created.id, { archived: true, published: false });
  assert.equal(store.productsForShop().some(item => item.id === created.id), false);
  database.seed();
  assert.equal(products.adminProducts().find(item => item.id === created.id)?.archived, true, "startup seed must not overwrite admin edits");
  assert.equal(store.can(admin, "products.update"), true);
});

test("catalogue options and pagination are backed by SQLite records", () => {
  const options = store.catalogueOptions();
  assert.ok(options.categories.includes("T-shirts")); assert.ok(options.brands.includes("FITORA")); assert.ok(options.sizes.includes("S"));
  const page = store.searchProducts({ page: 1, pageSize: 2, sort: "name" });
  assert.equal(page.products.length, 2); assert.ok(page.total >= page.products.length);
});
