import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("supplier lifecycle, idempotent purchase receipts, and storefront stock", async () => {
  process.env.FITORA_DATA_DIR = mkdtempSync(join(tmpdir(), "fitora-inventory-"));
  const store = await import("../src/lib/store");
  const ops = await import("../src/lib/inventory");
  const admin = await store.registerCustomer("Inventory Admin", "inventory-admin@example.test", "inventory-test-password");
  const receiver = await store.registerCustomer("Stock Receiver", "receiver@example.test", "inventory-test-password");
  const customer = await store.registerCustomer("Shopper", "shopper@example.test", "inventory-test-password");
  for (const [user, role] of [[admin, "ADMIN"], [receiver, "INVENTORY"]] as const) {
    store.storeDb().prepare("UPDATE StoreUser SET role=? WHERE id=?").run(role, user.id);
    user.role = role;
  }
  const variant = store.productsForShop()[0].variants[0];
  const available = () => store.productsForShop().flatMap(p => p.variants).find(v => v.id === variant.id)?.available;
  let sequence = 0;
  const run = (input: Record<string, unknown>, actor = admin) => ops.mutateInventory(actor, { requestId: "inventory-" + ++sequence, ...input });
  const supplier = { action: "supplier", name: "Textiles", contact: "Receiving desk", email: "textiles@example.test", phone: "", active: true };
  assert.throws(() => run(supplier, receiver), /Administrator/);
  assert.throws(() => run(supplier, customer));
  const created = run(supplier).suppliers[0] as { id: string; contact: string };
  assert.equal(created.contact, supplier.contact);
  const orderInput = { action: "order", supplierId: created.id, expected: "2027-03-20", lines: [{ variantId: variant.id, quantity: 10 }] };
  run({ ...supplier, id: created.id, active: false });
  assert.throws(() => run(orderInput), /active supplier/);
  run({ ...supplier, id: created.id, name: "Textiles Updated" });
  const order = run(orderInput).orders[0] as { id: string };
  assert.throws(() => run({ action: "deleteSupplier", id: created.id }), /history/);
  const other = run({ ...supplier, name: "Unused" }).suppliers.find(row => (row as { name: string }).name === "Unused") as { id: string };
  assert.equal(run({ action: "deleteSupplier", id: other.id }).suppliers.length, 1);

  const receipt = { action: "receipt", orderId: order.id, variantId: variant.id, good: 4, damaged: 1, requestId: "delivery-one" };
  run(receipt, receiver);
  run(receipt, receiver);
  assert.equal(available(), 4);
  assert.throws(() => run({ ...receipt, good: 5 }, receiver), /already used/);
  assert.throws(() => run({ ...receipt, good: 6, damaged: 0, requestId: "too-many" }, receiver), /outstanding/);
  assert.equal(available(), 4);
  run({ ...receipt, good: 4, damaged: 1, requestId: "delivery-two" }, receiver);
  assert.equal(available(), 8);
  assert.equal((ops.inventoryOperations().lines[0] as { damaged: number }).damaged, 2);
  assert.equal(ops.inventoryOperations().movements.filter(row => (row as { actor: string }).actor === "Stock Receiver").length, 4);
  run({ action: "receive", variantId: variant.id, quantity: 1, reason: "Unplanned delivery" }, receiver);
  store.storeDb().prepare("UPDATE StoreVariant SET reserved=3 WHERE id=?").run(variant.id);
  assert.throws(() => run({ action: "adjust", variantId: variant.id, quantity: -7, reason: "Stock count" }), /reserved/);
  run({ action: "damage", variantId: variant.id, quantity: 2, reason: "Damaged in storage" });
  run({ action: "adjust", variantId: variant.id, quantity: -1, reason: "Stock count" });
  assert.equal(available(), 3);
  const row = run({ action: "threshold", variantId: variant.id, quantity: 3 }).inventory.find(v => v.id === variant.id);
  assert.deepEqual([row?.onHand, row?.reserved, row?.available, row?.low], [6, 3, 3, true]);
});
