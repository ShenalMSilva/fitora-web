import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StoreUser } from "../src/lib/store";

const dataRoot = mkdtempSync(path.join(os.tmpdir(), "fitora-store-test-"));
process.env.FITORA_DATA_DIR = dataRoot;
process.env.FITORA_ADMIN_EMAIL = "store-admin@example.test";
process.env.FITORA_ADMIN_PASSWORD = "only-for-this-test-password";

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
    .get("store-admin@example.test") as StoreUser;
  customer = await store.registerCustomer("Test Customer", "customer@example.test", "customer-test-password");
});

after(() => {
  database.db().close();
  delete process.env.FITORA_ADMIN_EMAIL;
  delete process.env.FITORA_ADMIN_PASSWORD;
  delete process.env.FITORA_DATA_DIR;
  if (path.resolve(dataRoot).startsWith(path.resolve(os.tmpdir()))) rmSync(dataRoot, { recursive: true, force: true });
});

test("customer authentication and account permissions are isolated", async () => {
  assert.equal((await store.authenticateCustomer("customer@example.test", "customer-test-password")).id, customer.id);
  await assert.rejects(() => store.authenticateCustomer("customer@example.test", "wrong-password"), /incorrect/i);
  assert.equal(store.can(customer, "orders.read"), false);
  assert.equal(store.can(admin, "inventory.receive"), true);
  assert.equal(await store.isFittingOwner(admin), true);
  assert.equal(await store.isFittingOwner(customer), true);
});

test("stock receiving, checkout reservations, ownership and dispatch use atomic inventory", async () => {
  const product = store.productsForShop()[0];
  const variant = product.variants[0];
  store.receiveStock(admin, variant.id, 5, "Test receiving record");
  const inventory = () => store.inventoryList() as { id: string; available: number; onHand: number; reserved: number }[];
  assert.equal(inventory().find(row => row.id === variant.id)?.available, 5);

  store.addCartItem(customer.id, variant.id, 2);
  const order = store.placeOrder(customer, { customerName: "Test Customer", phone: "0771234567",
    addressLine1: "10 Example Road", city: "Colombo", paymentMethod: "COD" });
  assert.equal(order.orderStatus, "CONFIRMED");
  assert.equal(order.paymentStatus, "PENDING");
  assert.equal(order.items[0].unitPrice, variant.price);
  assert.equal(inventory().find(row => row.id === variant.id)?.available, 3);
  assert.throws(() => store.addCartItem(customer.id, variant.id, 4), /enough available stock/i);

  const secondCustomer = await store.registerCustomer("Other Customer", "other@example.test", "another-customer-password");
  assert.throws(() => store.getOrder(secondCustomer.id, order.id), /not found/i);
  store.updateFulfillment(admin, order.id, "PICKING");
  store.updateFulfillment(admin, order.id, "PACKED");
  store.updateFulfillment(admin, order.id, "DISPATCHED");
  assert.equal(inventory().find(row => row.id === variant.id)?.onHand, 3);
  assert.equal(inventory().find(row => row.id === variant.id)?.reserved, 0);
  assert.throws(() => store.updateFulfillment(admin, order.id, "DISPATCHED"), /cannot move/i);
});

test("checkout rejects overselling without consuming the cart", () => {
  const product = store.productsForShop()[0];
  const variant = product.variants[0];
  const cart = store.getCart(customer.id);
  assert.equal(cart.items.length, 0);
  assert.throws(() => store.addCartItem(customer.id, variant.id, 4), /enough available stock/i);
  assert.equal(store.getCart(customer.id).items.length, 0);
});

test("cancellation releases reservations and bank-transfer confirmation is explicit", () => {
  const variant = store.productsForShop()[0].variants[0];
  store.addCartItem(customer.id, variant.id, 2);
  const cancelled = store.placeOrder(customer, { customerName: "Test Customer", phone: "0771234567",
    addressLine1: "10 Example Road", city: "Colombo", paymentMethod: "COD" });
  assert.equal(store.inventoryList().find(row => row.id === variant.id)?.available, 1);
  assert.equal(store.cancelOrder(customer.id, cancelled.id).orderStatus, "CANCELLED");
  assert.equal(store.inventoryList().find(row => row.id === variant.id)?.available, 3);
  assert.throws(() => store.cancelOrder(customer.id, cancelled.id), /already cancelled/i);

  store.addCartItem(customer.id, variant.id, 1);
  const transfer = store.placeOrder(customer, { customerName: "Test Customer", phone: "0771234567",
    addressLine1: "10 Example Road", city: "Colombo", paymentMethod: "BANK_TRANSFER", proof: Buffer.from("fixture transfer slip") });
  assert.equal(transfer.paymentStatus, "PENDING");
  assert.equal(store.verifyBankTransfer(admin, transfer.id), true);
  assert.equal(store.getOrder(customer.id, transfer.id).paymentStatus, "PAID");
});

test("admin staff provisioning grants only operational permissions", async () => {
  await store.createStaffAccount(admin, { name: "Stock Clerk", email: "stock@example.test",
    password: "temporary-staff-password", role: "INVENTORY" });
  const staffUser = database.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?")
    .get("stock@example.test") as StoreUser;
  assert.equal(staffUser.role, "INVENTORY");
  assert.equal(store.can(staffUser, "inventory.receive"), true);
  assert.equal(store.can(staffUser, "orders.process"), false);
  await assert.rejects(() => store.createStaffAccount(staffUser, { name: "Manager", email: "manager@example.test",
    password: "manager-password-123", role: "MANAGER" }), /permission/i);
  store.updateStaffAccount(admin, staffUser.id, { active: false });
  assert.equal((database.db().prepare("SELECT active FROM StoreUser WHERE id=?").get(staffUser.id) as { active: number }).active, 0);
});

test("checkout idempotency prevents duplicate orders and stock reservations", () => {
  const variant = store.productsForShop()[0].variants[0];
  store.addCartItem(customer.id, variant.id, 1);
  const input = { customerName: "Test Customer", phone: "0771234567", addressLine1: "10 Example Road",
    city: "Colombo", paymentMethod: "COD" as const };
  const key = "test-idempotency-key-0001";
  const first = store.placeOrder(customer, input, key);
  const reservedAfterFirst = store.inventoryList().find(row => row.id === variant.id)?.reserved;
  const retry = store.placeOrder(customer, input, key);
  assert.equal(retry.id, first.id);
  assert.equal(store.inventoryList().find(row => row.id === variant.id)?.reserved, reservedAfterFirst);
  assert.equal((database.db().prepare("SELECT COUNT(*) AS count FROM StoreOrder WHERE userId=?").get(customer.id) as { count: number }).count, 4);
});

test("sessions, password reset and role changes revoke access", async () => {
  const user = await store.registerCustomer("Reset Customer", "reset@example.test", "old-password-123");
  const token = store.newSession(user.id);
  assert.equal(store.sessionUser(token)?.id, user.id);
  assert.equal(store.sessionUser(token)?.id, user.id);
  store.deleteSession(token);
  assert.equal(store.sessionUser(token), null);
  const session = store.newSession(user.id);
  const reset = store.issuePasswordReset(user.email)!;
  await store.resetPassword(reset, "new-password-123");
  assert.equal(store.sessionUser(session), null);
  await assert.rejects(store.resetPassword(reset, "another-password-123"), /invalid or expired/);
  await assert.rejects(store.authenticateCustomer(user.email, "old-password-123"), /incorrect/);
  const changed = await store.authenticateCustomer(user.email, "new-password-123");
  assert.throws(() => store.requirePermission(changed, "staff.manage"), /permission/);
  const expired = store.issuePasswordReset(user.email)!;
  database.db().prepare("UPDATE StorePasswordReset SET expiresAt=datetime('now','-1 hour') WHERE userId=?").run(user.id);
  await assert.rejects(store.resetPassword(expired, "newer-password-123"), /invalid or expired/);
  assert.equal(store.issuePasswordReset("absent@example.test"), null);
  const oldSession = store.newSession(user.id);
  store.updateStaffAccount(admin, user.id, { role: "MANAGER" });
  assert.equal(store.sessionUser(oldSession), null);
  const manager = await store.authenticateCustomer(user.email, "new-password-123");
  assert.throws(() => store.requirePermission(manager, "staff.manage"), /permission/);
  assert.equal(store.authDestination(manager.role), "/staff");
  const managerSession = store.newSession(user.id);
  store.updateStaffAccount(admin, user.id, { active: false });
  assert.equal(store.sessionUser(managerSession), null);
  await assert.rejects(store.authenticateCustomer(user.email, "new-password-123"), /incorrect/);
  store.updateStaffAccount(admin, user.id, { active: true, role: "ADMIN" });
  const ordinaryAdmin = await store.authenticateCustomer(user.email, "new-password-123");
  await assert.rejects(store.createStaffAccount(ordinaryAdmin, { name: "No Escalation", email: "no@example.test", password: "long-password-123", role: "ADMIN" }), /authorized/);
  assert.throws(() => store.updateStaffAccount(ordinaryAdmin, ordinaryAdmin.id, { role: "MANAGER" }), /own access/);
  assert.equal(store.authDestination("CUSTOMER"), "/account");
  assert.equal(store.authDestination("ADMIN"), "/admin");
  assert.equal(store.sessionCookie("test").httpOnly, true);
});

test("password change rotates sessions and every operational role has bounded permissions", async () => {
  const user = await store.registerCustomer("Change Customer", "change@example.test", "initial-password-123");
  const old = store.newSession(user.id);
  await assert.rejects(store.changePassword(user, "wrong-password-123", "replacement-password-123"), /incorrect/);
  const replacement = await store.changePassword(user, "initial-password-123", "replacement-password-123");
  assert.equal(store.sessionUser(old), null);
  assert.equal(store.sessionUser(replacement)?.id, user.id);
  for (const role of ["MANAGER", "INVENTORY", "ORDER_PROCESSING", "SUPPORT", "DELIVERY", "CUSTOMER"] as const) {
    assert.throws(() => store.requirePermission({ ...user, role }, "staff.manage"), /permission/);
  }
  assert.throws(() => store.requirePermission({ ...user, role: "INVENTORY" }, "orders.process"), /permission/);
  assert.throws(() => store.requirePermission({ ...user, role: "SUPPORT" }, "inventory.receive"), /permission/);
  assert.throws(() => store.requirePermission({ ...user, role: "DELIVERY" }, "payments.verify"), /permission/);
  assert.equal(store.can({ ...user, role: "ADMIN", active: 0 }, "staff.manage"), false);
  database.db().prepare("UPDATE StoreSession SET expiresAt=datetime('now','-1 minute') WHERE userId=?").run(user.id);
  assert.equal(store.sessionUser(replacement), null);
});

test("checkout snapshots a saved address, quotes shipping and exposes COD in the staff queue", () => {
  const variant = store.productsForShop()[0].variants[0];
  store.receiveStock(admin, variant.id, 10, "Checkout fixture stock");
  const address = store.createAddress(customer.id, { label: "Home", recipientName: "Saved Recipient",
    phone: "0771234567", addressLine1: "10 Saved Road", addressLine2: "Unit 2", city: "Colombo",
    district: "Colombo", province: "Western", country: "Sri Lanka", postalCode: "10100" });
  const input = { customerName: "", phone: "", addressLine1: "", city: "", addressId: address.id,
    paymentMethod: "COD" as const, shippingMethod: "EXPRESS" as const };
  store.addCartItem(customer.id, variant.id, 1);
  assert.throws(() => store.placeOrder(customer, { ...input, paymentMethod: "INVALID" as "COD" }), /supported payment/);
  assert.throws(() => store.placeOrder(customer, { ...input, addressId: "unknown" }), /saved delivery/);
  const db = database.db();
  const stock = () => db.prepare("SELECT onHand,reserved FROM StoreVariant WHERE id=?").get(variant.id) as { onHand: number; reserved: number };
  const before = stock();
  db.prepare("UPDATE StoreVariant SET reserved=onHand WHERE id=?").run(variant.id);
  assert.throws(() => store.placeOrder(customer, input), /enough stock/);
  assert.equal(store.getCart(customer.id).itemCount, 1);
  db.prepare("UPDATE StoreVariant SET reserved=? WHERE id=?").run(before.reserved, variant.id);

  const key = "saved-address-checkout-01";
  const order = store.placeOrder(customer, input, key);
  assert.equal(store.placeOrder(customer, input, key).id, order.id);
  assert.equal(stock().reserved, before.reserved + 1);
  assert.equal(order.customerName, "Saved Recipient");
  assert.equal(order.shipping, 1000);
  assert.equal(order.total, order.subtotal + 1000);
  const queued = store.staffOrderList().find(row => row.id === order.id);
  assert.equal(queued?.shippingMethod, "EXPRESS");
  assert.equal(JSON.parse(String(queued?.addressSnapshot)).addressLine2, "Unit 2");
  assert.equal(store.cancelOrder(customer.id, order.id).orderStatus, "CANCELLED");
  assert.equal(stock().reserved, before.reserved);

  const transfer = { ...input, paymentMethod: "BANK_TRANSFER" as const, proof: Buffer.from("fixture proof") };
  store.addCartItem(customer.id, variant.id, 1);
  const cancelled = store.placeOrder(customer, transfer);
  store.cancelOrder(customer.id, cancelled.id);
  assert.throws(() => store.verifyBankTransfer(admin, cancelled.id), /not awaiting/);
  store.addCartItem(customer.id, variant.id, 1);
  const pending = store.placeOrder(customer, transfer);
  assert.equal(store.staffOrderList().find(row => row.id === pending.id)?.hasProof, 1);
  store.updateFulfillment(admin, pending.id, "PICKING");
  store.updateFulfillment(admin, pending.id, "PACKED");
  assert.throws(() => store.updateFulfillment(admin, pending.id, "DISPATCHED"), /verify payment/i);
  store.verifyBankTransfer(admin, pending.id);
  assert.throws(() => store.verifyBankTransfer(admin, pending.id), /not awaiting/);
  store.updateFulfillment(admin, pending.id, "DISPATCHED");
});

test("development payment decline preserves the cart and approval is processed once", () => {
  const variant = store.productsForShop()[0].variants[0];
  store.addCartItem(customer.id, variant.id, 1);
  const input = { customerName: "Test Customer", phone: "0771234567", addressLine1: "10 Example Road",
    city: "Colombo", paymentMethod: "SIMULATED" as const, simulation: "failure" as const };
  const environment = process.env.NODE_ENV;
  Object.assign(process.env, { NODE_ENV: "development" });
  try {
    const key = "development-payment-01";
    assert.throws(() => store.placeOrder(customer, input, key), /declined/);
    assert.equal(store.getCart(customer.id).itemCount, 1);
    const approved = { ...input, simulation: "success" as const };
    const order = store.placeOrder(customer, approved, key);
    assert.equal(order.paymentStatus, "PAID");
    assert.equal(order.fulfillmentStatus, "UNFULFILLED");
    assert.equal(store.placeOrder(customer, approved, key).id, order.id);
    Object.assign(process.env, { NODE_ENV: "production" });
    assert.throws(() => store.placeOrder(customer, approved), /supported payment/);
  } finally {
    if (environment === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: environment });
  }
});

test("staff management, task isolation, permission narrowing, and deactivation", async () => {
  const workspace = await import("../src/lib/staff-workspace");
  const db = database.db();
  const makeStaff = async (name: string, role: string) => await store.createStaffAccount(admin, {
    name, role, email: role.toLowerCase() + "-workspace@example.test", password: "staff-workspace-password",
  }) as StoreUser;
  const manager = await makeStaff("Operations Manager", "MANAGER");
  const receiver = await makeStaff("Receiving Associate", "INVENTORY");
  const delivery = await makeStaff("Delivery Associate", "DELIVERY");
  const restricted = (error: unknown) => error instanceof Error && "status" in error && error.status === 403;
  assert.throws(() => workspace.staffWorkspace(customer), restricted);
  assert.throws(() => workspace.staffAdministration(manager), restricted);
  assert.throws(() => store.updateStaffAccount(manager, receiver.id, { role: "ADMIN" }), restricted);
  assert.throws(() => store.updateStaffAccount(admin, admin.id, { name: "Self edit" }), restricted);
  assert.throws(() => store.updateStaffAccount(admin, receiver.id, { restricted: ["staff.manage"] }), /belong to/);
  const token = store.newSession(receiver.id);
  store.updateStaffAccount(admin, receiver.id, { name: "Stock Associate", restricted: ["inventory.read"] });
  assert.equal(store.sessionUser(token), null);
  assert.throws(() => store.requirePermission(receiver, "inventory.receive"), restricted);
  store.updateStaffAccount(admin, receiver.id, { role: "ORDER_PROCESSING", email: "ord-workspace@example.test" });
  const updated = await store.authenticateCustomer("ord-workspace@example.test", "staff-workspace-password");
  assert.equal(updated.name, "Stock Associate");
  assert.equal(updated.role, "ORDER_PROCESSING");
  assert.equal(store.can(updated, "orders.process"), true);
  assert.equal(store.can(updated, "inventory.read"), true);

  const assignment = { action: "assign", assigneeId: receiver.id, title: "Check shipment", kind: "ISSUE" };
  assert.throws(() => workspace.updateWorkspace(delivery, assignment), restricted);
  const result = workspace.updateWorkspace(manager, assignment);
  assert.ok(result.reports);
  const task = result.assigned[0] as { id: string };
  assert.equal(workspace.staffWorkspace(delivery).assigned.length, 0);
  assert.equal(workspace.staffWorkspace(delivery).reports, null);
  assert.throws(() => workspace.updateWorkspace(delivery, { action: "status", id: task.id, status: "DONE" }), /not found/);
  const notice = workspace.staffWorkspace(updated).notices[0] as { id: string };
  assert.throws(() => workspace.updateWorkspace(delivery, { action: "read", id: notice.id }), /not found/);
  workspace.updateWorkspace(updated, { action: "read", id: notice.id });
  workspace.updateWorkspace(updated, { action: "status", id: task.id, status: "BLOCKED" });
  assert.equal(workspace.staffWorkspace(manager).notices.length, 1);

  const activeSession = store.newSession(updated.id);
  store.updateStaffAccount(admin, updated.id, { active: false });
  assert.equal(store.sessionUser(activeSession), null);
  await assert.rejects(() => store.authenticateCustomer(updated.email, "staff-workspace-password"));
  assert.throws(() => workspace.updateWorkspace(manager, { ...assignment, action: "reassign", id: task.id }), /active staff/);
  workspace.updateWorkspace(manager, { action: "reassign", id: task.id, assigneeId: delivery.id });
  assert.equal(workspace.staffWorkspace(delivery).tasks.length, 1);
  assert.ok(workspace.staffAdministration(admin).activity.length >= 6);
  assert.equal((db.prepare("SELECT status FROM StoreStaffTask WHERE id=?").get(task.id) as { status: string }).status, "OPEN");
});

test("assigned order progresses through shipment, failed attempt, COD and customer tracking", async () => {
  const ops = await import("../src/lib/fulfillment");
  const { orderDocument } = await import("../src/lib/order-document");
  const manager = await store.createStaffAccount(admin, { name:"Shipping Manager", email:"shipping-manager@example.test",
    role:"MANAGER", password:"shipping-test-password" }) as StoreUser;
  const processor = await store.createStaffAccount(admin, { name:"Picker", email:"shipping-picker@example.test",
    role:"ORDER_PROCESSING", password:"shipping-test-password" }) as StoreUser;
  const driver = await store.createStaffAccount(admin, { name:"Driver", email:"shipping-driver@example.test",
    role:"DELIVERY", password:"shipping-test-password" }) as StoreUser;
  const outsider = await store.registerCustomer("Other Shopper", "shipping-other@example.test","shipping-test-password");
  const variant = store.productsForShop()[0].variants[0];
  store.receiveStock(admin,variant.id,10,"Shipping test stock");
  const input = { customerName:"Shipping Customer", phone:"0771234567", addressLine1:"100 Shipping Road", city:"Colombo",
    district:"Colombo", paymentMethod:"COD" as const, shippingMethod:"EXPRESS" as const };
  assert.throws(() => ops.configureShipping(processor,{ zone:"Colombo",method:"EXPRESS",fee:775,freeFrom:null,active:true }),/manager or admin/);
  ops.configureShipping(manager,{ zone:"Colombo",method:"EXPRESS",fee:775,freeFrom:null,active:false });
  store.addCartItem(customer.id,variant.id,2);
  assert.throws(() => store.placeOrder(customer,input),/unavailable/);
  ops.configureShipping(manager,{ zone:"Colombo",method:"EXPRESS",fee:775,freeFrom:null,active:true });
  const order = store.placeOrder(customer,input);
  assert.equal(order.shipping,775);
  const stock = () => store.inventoryList().find(row => row.id === variant.id)!;
  const reserved = stock();
  const step = (actor:StoreUser, action:string, fields:object = {}) => ops.fulfillOrder(actor,{ orderId:order.id,action,...fields });
  assert.equal(ops.fulfillmentQueue(manager,order.orderNumber).count,1);
  assert.equal(ops.fulfillmentQueue(processor,order.orderNumber).count,1);
  assert.equal(ops.fulfillmentQueue(driver,order.orderNumber).count,0);
  step(processor,"pick");
  assert.throws(() => step(processor,"pack",{ verified:[] }),/verify every/i);
  const line = ops.fulfillmentQueue(processor,order.orderNumber).orders[0].items[0] as { id:string };
  step(processor,"pack",{ verified:[line.id] });
  assert.match(await orderDocument(ops.packingOrder(processor,order.id),"packing-slip").text(),new RegExp(variant.sku));
  assert.throws(() => step(processor,"ship"),/shipping or fulfillment fields/);
  step(processor,"ship",{ riderId:driver.id });
  assert.throws(() => step(processor,"ship",{ riderId:driver.id }),/not found or cancelled/);
  const tracking = ops.fulfillmentQueue(driver).orders[0].tracking as string;
  assert.equal(stock().onHand,reserved.onHand-2);
  assert.equal(stock().reserved,reserved.reserved-2);
  assert.equal(ops.fulfillmentQueue(driver,tracking).count,1);
  step(driver,"out");
  step(driver,"failed",{ note:"Recipient unavailable" });
  assert.throws(() => step(driver,"deliver",{ collected:true }),/out for delivery/);
  step(driver,"out");
  assert.throws(() => step(driver,"deliver"),/COD collection/);
  step(driver,"deliver",{ collected:true });
  assert.throws(() => step(driver,"deliver",{ collected:true }),/dispatched/);
  assert.throws(() => ops.customerOrderDetail(outsider.id,order.id),/not found/);
  const detail = ops.customerOrderDetail(customer.id,order.id);
  assert.equal(detail.shipment?.tracking,tracking);
  assert.equal(detail.fulfillmentStatus,"DELIVERED");
  assert.equal(detail.paymentStatus,"PAID");
  assert.deepEqual(detail.events.map(event => (event as { kind:string }).kind),
    ["SHIPMENT_CREATED","DISPATCHED","OUT_FOR_DELIVERY","FAILED_ATTEMPT","OUT_FOR_DELIVERY","DELIVERED"]);
  const invoice = orderDocument(detail,"invoice");
  assert.match(invoice.headers.get("content-disposition") ?? "",/invoice/);
  assert.match(await invoice.text(),new RegExp(tracking));
  assert.equal(stock().onHand,reserved.onHand-2);
});

test("returns enforce ownership, inspect stock, allocate exchanges and prevent duplicate manual refunds", async () => {
  const returns = await import("../src/lib/returns");
  const makeStaff = async (role: string) => await store.createStaffAccount(admin,{name:"Returns " + role,
    email:"returns-" + role.toLowerCase() + "@example.test",role,password:"returns-staff-password"}) as StoreUser;
  const support = await makeStaff("SUPPORT");
  const inventory = await makeStaff("INVENTORY");
  const stranger = await store.registerCustomer("Returns Stranger","returns-stranger@example.test","returns-test-password");
  const product = store.productsForShop().find(p => p.variants.length > 1)!;
  const [original,replacement] = product.variants;
  store.receiveStock(admin,original.id,8,"Returns test stock");
  store.addCartItem(customer.id,original.id,4);
  const order = store.placeOrder(customer,{customerName:"Returns Customer",phone:"0771234567",
    addressLine1:"10 Example Road",city:"Colombo",paymentMethod:"BANK_TRANSFER",proof:Buffer.from("fixture transfer slip")});
  assert.equal(returns.customerReturns(customer,order.id).eligible,false);
  store.verifyBankTransfer(admin,order.id);
  for (const status of ["PICKING","PACKED","DISPATCHED","DELIVERED"]) store.updateFulfillment(admin,order.id,status);
  const siteContent = await import("../src/lib/site-content");
  siteContent.saveSiteSettings(admin,{returnsEnabled:"0"});
  assert.equal(returns.customerReturns(customer,order.id).eligible,false);
  assert.throws(()=>returns.requestReturn(customer,order.id,{itemId:"missing",quantity:1,reason:"SIZE_FIT",resolution:"REFUND"}),/Only delivered, paid orders are eligible/i);
  siteContent.saveSiteSettings(admin,{returnsEnabled:"1",returnWindowDays:"14"});
  database.db().prepare("UPDATE StoreOrderHistory SET createdAt='2020-01-01 00:00:00' WHERE orderId=? AND kind='FULFILLMENT' AND toStatus='DELIVERED'").run(order.id);
  assert.equal(returns.customerReturns(customer,order.id).eligible,false);
  database.db().prepare("UPDATE StoreOrderHistory SET createdAt=CURRENT_TIMESTAMP WHERE orderId=? AND kind='FULFILLMENT' AND toStatus='DELIVERED'").run(order.id);
  assert.equal(returns.customerReturns(customer,order.id).eligible,true);
  assert.throws(() => returns.customerReturns(stranger,order.id),/not found/i);
  assert.throws(() => returns.staffReturns(customer),/access required/i);
  const item = returns.customerReturns(customer,order.id).items[0];
  const body = {itemId:item.id,quantity:1,reason:"SIZE_FIT",resolution:"REFUND"};
  const rejected = returns.requestReturn(customer,order.id,body);
  assert.throws(() => returns.advanceReturn(inventory,rejected,{action:"reject",note:"Wrong role"}),/permission/);
  returns.advanceReturn(support,rejected,{action:"reject",note:"Ineligible condition"});
  assert.equal(returns.customerReturns(customer,order.id).items[0].returnable,4);

  const refund = returns.requestReturn(customer,order.id,{...body,quantity:2},Buffer.from("fixture evidence"));
  assert.throws(() => returns.returnEvidence(stranger,refund),/not found/i);
  assert.ok(returns.returnEvidence(support,refund).length);
  const stock = (id:string) => store.inventoryList().find(row => row.id === id)!;
  const before = stock(original.id).onHand;
  const step = (user:StoreUser,id:string,action:string,fields:object = {}) => returns.advanceReturn(user,id,{action,...fields});
  step(support,refund,"approve",{note:"Eligible return"});
  step(inventory,refund,"receive");
  step(inventory,refund,"inspect",{resellable:1,note:"One item is damaged"});
  assert.equal(stock(original.id).onHand,before+1);
  assert.throws(() => step(inventory,refund,"inspect",{resellable:2,note:"Duplicate inspection"}),/cannot move/);
  step(support,refund,"escalate",{note:"Ready for review"});
  assert.throws(() => step(support,refund,"approveRefund",{note:"Unauthorized approval"}),/permission/);
  step(admin,refund,"approveRefund",{note:"Verified payment"});
  assert.throws(() => step(admin,refund,"recordRefund",{reference:"MANUAL-001"}),/confirm/i);
  step(admin,refund,"recordRefund",{reference:"MANUAL-001",confirmed:true});
  assert.throws(() => step(admin,refund,"recordRefund",{reference:"MANUAL-002",confirmed:true}),/cannot move/);
  const refundRow = database.db().prepare("SELECT amount FROM StoreManualRefund WHERE returnId=?").get(refund) as {amount:number};
  assert.equal(refundRow.amount,2*original.price);

  const secondRefund = returns.requestReturn(customer,order.id,body);
  step(support,secondRefund,"approve",{note:"Eligible"});
  step(inventory,secondRefund,"receive");
  step(inventory,secondRefund,"inspect",{resellable:0,note:"Damaged"});
  step(support,secondRefund,"escalate",{note:"Review refund"});
  step(admin,secondRefund,"approveRefund",{note:"Verified"});
  assert.throws(() => step(admin,secondRefund,"recordRefund",{reference:"manual-001",confirmed:true}),/already recorded/);
  assert.equal(stock(original.id).onHand,before+1);

  const exchange = returns.requestReturn(customer,order.id,{...body,resolution:"EXCHANGE",exchangeVariantId:replacement.id});
  assert.throws(() => returns.requestReturn(customer,order.id,body),/valid quantity/);
  step(support,exchange,"approve",{note:"Eligible exchange"});
  step(inventory,exchange,"receive");
  step(inventory,exchange,"inspect",{resellable:1,note:"Resellable"});
  if (stock(replacement.id).available === 0) assert.throws(() => step(admin,exchange,"authorizeExchange",{note:"Approve replacement"}),/unavailable/);
  store.receiveStock(admin,replacement.id,3,"Replacement stock");
  const replacementBefore = stock(replacement.id);
  step(admin,exchange,"authorizeExchange",{note:"Replacement approved"});
  assert.equal(stock(replacement.id).reserved,replacementBefore.reserved+1);
  assert.equal(stock(replacement.id).available,replacementBefore.available-1);
  step(inventory,exchange,"issueExchange");
  assert.throws(() => step(inventory,exchange,"issueExchange"),/cannot move/);
  assert.equal(stock(replacement.id).onHand,replacementBefore.onHand-1);
  assert.equal(stock(replacement.id).reserved,replacementBefore.reserved);
});
