import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StoreUser } from "../src/lib/store";

const dataRoot = mkdtempSync(path.join(os.tmpdir(), "fitora-cart-test-"));
process.env.FITORA_DATA_DIR = dataRoot;
process.env.FITORA_ADMIN_EMAIL = "cart-admin@example.test";
process.env.FITORA_ADMIN_PASSWORD = "cart-admin-only-test-password";

let store!: typeof import("../src/lib/store");
let database!: typeof import("../src/lib/db");
let admin!: StoreUser;
let customer!: StoreUser;

before(async () => {
  store = await import("../src/lib/store");
  database = await import("../src/lib/db");
  store.storeDb();
  await store.createAdminUserFromEnvironment();
  admin = database.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?")
    .get("cart-admin@example.test") as StoreUser;
  customer = await store.registerCustomer("Cart Customer", "cart-customer@example.test", "cart-test-password-123");
});

after(() => {
  database.db().close();
  delete process.env.FITORA_ADMIN_EMAIL;
  delete process.env.FITORA_ADMIN_PASSWORD;
  delete process.env.FITORA_DATA_DIR;
  if (path.resolve(dataRoot).startsWith(path.resolve(os.tmpdir()))) rmSync(dataRoot, { recursive: true, force: true });
});

test("cart add, quantity, variant change, refresh persistence, and remove use stored variant data", () => {
  const product = store.productsForShop().find(candidate => candidate.variants.length >= 3);
  assert.ok(product, "fixture product has at least three size/color variants");
  const first = product.variants[0];
  const second = product.variants.find(variant => variant.id !== first.id && (variant.size !== first.size || variant.color !== first.color));
  const unavailable = product.variants.find(variant => variant.id !== first.id && variant.id !== second?.id && variant.available === 0);
  assert.ok(second, "fixture has another variant of the same product");
  assert.ok(unavailable, "fixture has an out-of-stock variant");
  store.receiveStock(admin, first.id, 8, "Cart test stock");
  store.receiveStock(admin, second.id, 8, "Cart test stock");

  let cart = store.addCartItem(customer.id, first.id, 1);
  assert.equal(cart.itemCount, 1);
  assert.equal(cart.items[0].variantId, first.id);
  assert.equal(cart.items[0].sku, first.sku);
  assert.equal(cart.items[0].price, first.price);
  assert.equal(cart.items[0].variants.some(variant => variant.id === second.id), true);

  cart = store.setCartQuantity(customer.id, cart.items[0].cartItemId, 3);
  assert.equal(cart.items[0].quantity, 3);
  cart = store.changeCartVariant(customer.id, cart.items[0].cartItemId, second.id);
  assert.equal(cart.items[0].variantId, second.id);
  assert.equal(cart.items[0].size, second.size);
  assert.equal(cart.items[0].color, second.color);

  // A fresh read represents a page refresh: the variant and quantity are loaded from SQLite.
  cart = store.getCart(customer.id);
  assert.equal(cart.items[0].variantId, second.id);
  assert.equal(cart.items[0].quantity, 3);
  assert.equal(cart.subtotal, second.price * 3);
  assert.equal(cart.discount, 0);
  assert.equal(cart.shipping, cart.subtotal >= 10000 ? 0 : 500);
  assert.equal(cart.total, cart.subtotal + cart.shipping);

  store.addCartItem(customer.id, first.id, 1);
  const firstItem = store.getCart(customer.id).items.find(item => item.variantId === first.id)!;
  cart = store.changeCartVariant(customer.id, firstItem.cartItemId, second.id);
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0].variantId, second.id);
  assert.equal(cart.items[0].quantity, 4);

  assert.throws(() => store.setCartQuantity(customer.id, cart.items[0].cartItemId, 0.5), /quantity/i);
  assert.throws(() => store.setCartQuantity(customer.id, cart.items[0].cartItemId, 21), /quantity/i);
  assert.throws(() => store.addCartItem(customer.id, first.id, 0), /quantity/i);
  assert.throws(() => store.addCartItem(customer.id, first.id, 1.5), /quantity/i);
  assert.throws(() => store.addCartItem(customer.id, first.id, 21), /quantity/i);
  assert.throws(() => store.setCartQuantity(customer.id, cart.items[0].cartItemId, 9), /enough available stock/i);
  assert.throws(() => store.addCartItem(customer.id, unavailable.id, 1), /enough available stock/i);
  assert.throws(() => store.changeCartVariant(customer.id, cart.items[0].cartItemId, unavailable.id), /not enough stock/i);

  cart = store.setCartQuantity(customer.id, cart.items[0].cartItemId, 0);
  assert.equal(cart.items.length, 0);
  assert.equal(cart.itemCount, 0);
  assert.equal(cart.subtotal, 0);
  assert.equal(cart.shipping, 0);
  assert.equal(cart.total, 0);
});

test("guest carts persist, use secure cookie settings, and merge into account carts within stock", async () => {
  const product = store.productsForShop().find(candidate => candidate.variants.length >= 2)!;
  const [first, second] = product.variants;
  database.db().prepare("UPDATE StoreVariant SET onHand=8,reserved=0 WHERE id=?").run(first.id);
  database.db().prepare("UPDATE StoreVariant SET onHand=8,reserved=0 WHERE id=?").run(second.id);

  const token = store.createGuestCart();
  const cookie = store.guestCartCookie(token);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, "lax");
  assert.equal(cookie.path, "/");
  const guestCart = store.addGuestCartItem(token, first.id, 2)!;
  assert.equal(guestCart.guest, true);
  assert.equal(guestCart.itemCount, 2);
  assert.equal(store.guestCartItemCount(token), 2);
  assert.equal(store.getGuestCart(token)?.items[0].sku, first.sku);

  const mergeTarget = await store.registerCustomer("Guest Merge", "guest-merge@example.test", "guest-merge-password-123");
  assert.equal(store.mergeGuestCartIntoUser(mergeTarget.id, token).remainingCount, 0);
  assert.equal(store.getCart(mergeTarget.id).items[0].variantId, first.id);
  assert.equal(store.getCart(mergeTarget.id).items[0].quantity, 2);
  assert.equal(store.getGuestCart(token)?.itemCount, 0);

  const constrained = await store.registerCustomer("Stock Limit", "stock-limit@example.test", "stock-limit-password-123");
  store.addCartItem(constrained.id, second.id, 7);
  const limitedToken = store.createGuestCart();
  store.addGuestCartItem(limitedToken, second.id, 2);
  assert.equal(store.mergeGuestCartIntoUser(constrained.id, limitedToken).remainingCount, 1);
  const cart = store.getCart(constrained.id);
  assert.equal(cart.items.find(item => item.variantId === second.id)?.quantity, 8);
  assert.equal(store.guestCartItemCount(limitedToken), 1);
});
