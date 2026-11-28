import { randomUUID } from "node:crypto";
import path from "node:path";
import { root } from "../src/lib/db";
import * as store from "../src/lib/store";
import { fulfillOrder } from "../src/lib/fulfillment";
import { mutateInventory, inventoryOperations } from "../src/lib/inventory";
import { savePromotion } from "../src/lib/promotions";
import { customerReturns, requestReturn } from "../src/lib/returns";
import { createSupportTicket, updateSupportTicket } from "../src/lib/support";
import { saveReview } from "../src/lib/reviews";
import { updateWorkspace } from "../src/lib/staff-workspace";

async function seed() {
  const password = process.env.FITORA_DEMO_PASSWORD ?? "";
  if (process.env.NODE_ENV !== "development" || process.env.FITORA_SEED_LOCAL_SCENARIOS !== "1" || !password) {
    throw new Error("Requires development mode, FITORA_SEED_LOCAL_SCENARIOS=1 and FITORA_DEMO_PASSWORD.");
  }
  const db = store.storeDb();
  const actor = db.prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=? AND active=1 AND role='SUPER_ADMIN'")
    .get("admin@fitora.local") as store.StoreUser | undefined;
  if (!actor) throw new Error("The local FITORA Super Admin is required.");
  const users = db.prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?");
  const now = new Date();
  const expiry = new Date(+now + 72 * 60 * 60 * 1000);
  const batch = now.toISOString().slice(0, 10);
  const tag = "FITORA-DEMO-" + batch;
  const coupon = "TEST3DAY-" + batch.replaceAll("-", "");
  const backup = path.join(root, "fitora-before-demo-" + randomUUID() + ".sqlite");
  await db.backup(backup);
  db.exec("CREATE TABLE IF NOT EXISTS FitoraDemoScenario (tag TEXT PRIMARY KEY, expiresAt TEXT NOT NULL)");
  if (db.prepare("SELECT 1 FROM FitoraDemoScenario WHERE tag=?").get(tag)) throw new Error("Today's demo scenarios already exist.");
  async function demoUser(label: string, role: store.Role) {
    const email = "demo-" + label.toLowerCase() + "@fitora.local";
    const existing = users.get(email) as store.StoreUser | undefined;
    if (existing) {
      const verified = await store.authenticateCustomer(email, password);
      if (verified.role !== role) throw new Error("Unexpected role for " + email);
      return verified;
    }
    return (role === "CUSTOMER"
      ? await store.registerCustomer("Demo " + label, email, password!)
      : await store.createStaffAccount(actor!, { name: "Demo " + label, email, password: password!, role })) as store.StoreUser;
  }
  const customer = await demoUser("Shopper", "CUSTOMER");
  const processing = await demoUser("Processing", "ORDER_PROCESSING");
  const driver = await demoUser("Delivery", "DELIVERY");
  const receiver = await demoUser("Inventory", "INVENTORY");
  const support = await demoUser("Support", "SUPPORT");

  const result = db.transaction(() => {
    db.prepare("INSERT INTO FitoraDemoScenario(tag,expiresAt) VALUES (?,?)").run(tag, expiry.toISOString());
    const products = store.productsForShop();
    const variants = products.flatMap(product => product.variants);
    if (!variants.length) throw new Error("No published product variants are available.");
    let topUps = 0;
    for (const variant of variants) {
      if (variant.available >= 24) continue;
      store.receiveStock(actor, variant.id, 24 - variant.available, tag + " testing stock");
      topUps++;
    }
    const address = store.listAddresses(customer.id)[0] ?? store.createAddress(customer.id, {
      label: "Demo delivery", recipientName: customer.name, phone: "0770000000",
      addressLine1: "10 Demo Lane", city: "Colombo", district: "Colombo", postalCode: "00100",
    });
    savePromotion(db, { name: "Demo three-day discount", code: coupon, kind: "PERCENT", value: 10, expiresAt: expiry.toISOString() });
    for (const product of products.slice(0, 3)) store.saveFavorite(customer.id, product.id, true);
    const orders = [];
    for (const [index, stage] of ["pending", "picking", "packed", "dispatch", "return", "review"].entries()) {
      const variant = variants[index % variants.length];
      store.addCartItem(customer.id, variant.id, stage === "return" ? 2 : 1);
      const order = store.placeOrder(customer, {
        customerName: customer.name, phone: address.phone, addressLine1: address.addressLine1, city: address.city,
        addressId: address.id, paymentMethod: index < 2 ? "BANK_TRANSFER" : "COD", notes: tag + " " + stage,
        couponCode: index === 0 ? coupon : undefined,
      }, tag + "-" + stage);
      orders.push(stage + " " + order.orderNumber);
      if (stage === "pending") continue;
      if (index === 1) store.verifyBankTransfer(actor, order.id);
      const step = (user: store.StoreUser, action: string, extra = {}) => fulfillOrder(user, { orderId: order.id, action, ...extra });
      step(actor, "assign", { team: "processing", assigneeId: processing.id });
      step(actor, "assign", { team: "delivery", assigneeId: driver.id });
      step(processing, "pick");
      if (stage === "picking") continue;
      const orderLines = db.prepare("SELECT id FROM StoreOrderItem WHERE orderId=?").all(order.id) as { id: string }[];
      step(processing, "pack", { verified: orderLines.map(item => item.id) });
      if (stage === "packed") continue;
      step(processing, "ship", { courier: "FITORA Demo Courier", tracking: tag + "-" + stage });
      step(processing, "dispatch");
      if (stage === "dispatch") continue;
      step(driver, "out");
      step(driver, "deliver", { collected: true });
      if (stage === "return") {
        const item = customerReturns(customer, order.id).items[0];
        requestReturn(customer, order.id, { itemId: item.id, quantity: 1, reason: "SIZE_FIT", resolution: "REFUND" });
      } else {
        const review = saveReview(customer, { orderItemId: orderLines[0].id, rating: 4, title: "Demo review", body: "Sample verified purchase review for moderation testing." });
        if (!review) throw new Error("The demo review was not saved.");
      }
    }
    store.addCartItem(customer.id, variants[0].id, 1);
    const ticket = createSupportTicket(customer, { category: "ORDER", priority: "HIGH", subject: "Demo delivery enquiry", message: "Could you confirm the next delivery step for this demo order?" });
    updateSupportTicket(actor, ticket, { action: "assign", assigneeId: support.id });
    updateSupportTicket(support, ticket, { action: "reply", message: "This demo order can be tracked from My orders." });
    updateWorkspace(actor, { action: "assign", kind: "WORK", assigneeId: receiver.id, title: "Demo stock receipt", description: "Receive the remaining purchase order items during testing." });
    const supplierName = "FITORA Demo Supplier " + batch;
    mutateInventory(actor, { action: "supplier", requestId: tag + "-supplier", name: supplierName, contact: "Demo receiving", email: "supplier@example.test", phone: "", active: true });
    const supplier = inventoryOperations().suppliers.find(row => (row as { name: string }).name === supplierName) as { id: string };
    mutateInventory(actor, { action: "order", requestId: tag + "-po", supplierId: supplier.id, expected: expiry.toISOString().slice(0, 10), lines: [{ variantId: variants[0].id, quantity: 12 }] });
    return { products: products.length, variants: variants.length, topUps, orders, coupon, expiresAt: expiry.toISOString(), backup };
  }).immediate();
  console.log(JSON.stringify(result, null, 2));
}

seed().catch(error => { console.error(error); process.exitCode = 1; });
