import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dataRoot = mkdtempSync(path.join(os.tmpdir(), "fitora-account-test-"));
process.env.FITORA_DATA_DIR = dataRoot;
let store!: typeof import("../src/lib/store");
let database!: typeof import("../src/lib/db");
let first!: import("../src/lib/store").StoreUser;
let second!: import("../src/lib/store").StoreUser;

before(async () => {
  store = await import("../src/lib/store");
  database = await import("../src/lib/db");
  store.storeDb();
  first = await store.registerCustomer("First Customer", "first@example.test", "first-customer-password");
  second = await store.registerCustomer("Second Customer", "second@example.test", "second-customer-password");
});

after(() => {
  database.db().close();
  delete process.env.FITORA_DATA_DIR;
  rmSync(dataRoot, { recursive: true, force: true });
});

test("customer profile updates and email ownership are isolated", async () => {
  const updated = await store.updateAccountDetails(first, {
    name: "First Updated", email: "first-updated@example.test", phone: "0771234567", currentPassword: "first-customer-password",
  });
  assert.equal(updated.name, "First Updated");
  assert.equal(updated.phone, "0771234567");
  first = database.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE id=?").get(first.id) as import("../src/lib/store").StoreUser;
  assert.equal(store.accountDetails(second.id).name, "Second Customer");
  await assert.rejects(() => store.updateAccountDetails(second, {
    name: "Second Customer", email: "first-updated@example.test", phone: "", currentPassword: "second-customer-password",
  }), /already in use/i);
});

test("address book persists defaults and prevents cross-customer access", () => {
  const address = store.createAddress(first.id, {
    label: "Home", recipientName: "First Updated", phone: "0771234567", addressLine1: "10 Galle Road", addressLine2: "", city: "Colombo",
    district: "Colombo", province: "Western", postalCode: "00300", country: "Sri Lanka", isDefaultShipping: true, isDefaultBilling: true,
  });
  assert.equal(store.listAddresses(first.id).find(item => item.id === address.id)?.isDefaultShipping, 1);
  const secondAddress = store.createAddress(first.id, {
    label: "Office", recipientName: "First Updated", phone: "0771234567", addressLine1: "20 Main Street", city: "Kandy",
    district: "Kandy", province: "Central", postalCode: "20000", country: "Sri Lanka", isDefaultShipping: true,
  });
  assert.equal(store.listAddresses(first.id).find(item => item.id === secondAddress.id)?.isDefaultShipping, 1);
  assert.equal(store.listAddresses(first.id).find(item => item.id === address.id)?.isDefaultShipping, 0);
  assert.throws(() => store.updateAddress(second.id, address.id, { city: "Galle" }), /not found/i);
  assert.throws(() => store.deleteAddress(second.id, address.id), /not found/i);
  store.deleteAddress(first.id, secondAddress.id);
  assert.equal(store.listAddresses(first.id).length, 1);
});

test("wishlist persistence, move-to-cart, and account deactivation retain ownership boundaries", async () => {
  const product = store.productsForShop()[0];
  const variant = product.variants[0];
  const admin = (await store.registerCustomer("Stock Owner", "stock-owner@example.test", "stock-owner-password"));
  database.db().prepare("UPDATE StoreUser SET role='ADMIN' WHERE id=?").run(admin.id);
  const stockAdmin = database.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE id=?").get(admin.id) as import("../src/lib/store").StoreUser;
  store.receiveStock(stockAdmin, variant.id, 2, "Account test stock");
  store.saveFavorite(first.id, product.id, true);
  assert.equal(store.favoritesFor(first.id).some(item => item.id === product.id), true);
  assert.equal(store.favoritesFor(second.id).some(item => item.id === product.id), false);
  store.wishlistMoveToCart(first.id, product.id, variant.id);
  assert.equal(store.getCart(first.id).items.some(item => item.productId === product.id), true);
  assert.throws(() => store.wishlistMoveToCart(second.id, product.id, variant.id), /wishlist first/i);
  await store.deactivateAccount(first, "first-customer-password");
  assert.equal((database.db().prepare("SELECT active FROM StoreUser WHERE id=?").get(first.id) as { active: number }).active, 0);
  assert.equal(store.listAddresses(first.id).length, 1, "deactivation must retain addresses");
  assert.equal(store.favoritesFor(first.id).some(item => item.id === product.id), true, "deactivation must retain wishlist records");
});
