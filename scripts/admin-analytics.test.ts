import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StoreUser } from "../src/lib/store";

const dataRoot=mkdtempSync(path.join(os.tmpdir(),"fitora-admin-analytics-"));
process.env.FITORA_DATA_DIR=dataRoot;
process.env.FITORA_ADMIN_EMAIL="reports-admin@example.test";
process.env.FITORA_ADMIN_PASSWORD="analytics-test-admin-password";
let store!:typeof import("../src/lib/store");
let database!:typeof import("../src/lib/db");
let reporting!:typeof import("../src/lib/admin-reporting");
let audit!:typeof import("../src/lib/audit-log");
let fitting!:typeof import("../src/lib/db");
let content!:typeof import("../src/lib/site-content");
let admin!:StoreUser;
let customer!:StoreUser;

before(async()=>{
  store=await import("../src/lib/store");database=await import("../src/lib/db");
  reporting=await import("../src/lib/admin-reporting");audit=await import("../src/lib/audit-log");fitting=database;content=await import("../src/lib/site-content");
  store.storeDb();await store.createAdminUserFromEnvironment();
  admin=database.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?").get("reports-admin@example.test") as StoreUser;
  customer=await store.registerCustomer("Analytics Customer","analytics-customer@example.test","analytics-customer-password");
});
after(()=>{
  database.db().close();delete process.env.FITORA_ADMIN_EMAIL;delete process.env.FITORA_ADMIN_PASSWORD;delete process.env.FITORA_DATA_DIR;
  if(path.resolve(dataRoot).startsWith(path.resolve(os.tmpdir())))rmSync(dataRoot,{recursive:true,force:true});
});

test("dashboard and date-filtered reports calculate from actual order and inventory rows",()=>{
  const product=store.productsForShop()[0];const variant=product.variants[0];
  store.receiveStock(admin,variant.id,5,"analytics fixture stock");
  store.addCartItem(customer.id,variant.id,2);
  const order=store.placeOrder(customer,{customerName:"Analytics Customer",phone:"0771234567",addressLine1:"10 Example Road",city:"Colombo",paymentMethod:"BANK_TRANSFER",proof:Buffer.from("fixture transfer slip")});
  store.verifyBankTransfer(admin,order.id);
  const today=new Date().toISOString().slice(0,10);const range=reporting.reportRange(today,today);
  const dashboard=reporting.adminDashboard(admin);
  assert.ok(dashboard.metrics.sales>=order.total);
  assert.ok(dashboard.metrics.orders>=1);assert.ok(dashboard.metrics.customers>=1);assert.ok(dashboard.metrics.products>=1);
  const reports=reporting.adminReports(admin,range,"day");
  assert.ok(reports.sales.some(row=>(row as {grossSales:number}).grossSales>=order.total));
  assert.ok(reports.salesByProduct.some(row=>(row as {units:number}).units>=2));
  assert.ok((reports.inventory as {onHand:number}).onHand>=5);
  assert.ok(reports.movements.some(row=>(row as {sku:string}).sku===variant.sku));
  assert.throws(()=>reporting.reportRange("2020-01-01","2022-01-01"),/up to one year/i);
  assert.equal(reporting.adminReports(admin,reporting.reportRange("2020-01-01","2020-01-02")).sales.length,0);
});

test("AI reporting exposes safe metadata and cache counts without photo or secret data",()=>{
  const profile=database.db().prepare("SELECT id FROM UserProfile WHERE ownerUserId=? ORDER BY id LIMIT 1").get(customer.id) as {id:number};
  const product=store.productsForShop()[0];const db=database.db();
  db.prepare(`INSERT INTO TryOnResult(id,profileId,productId,model,inputHash,photoVersion,maskVersion,status,usage,errorMessage,cacheHits)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run("analytics-ai-success",profile.id,product.id,"test-model","hash-success",1,1,"success",JSON.stringify({input_tokens:12,output_tokens:8,total_tokens:20}),"",3);
  db.prepare(`INSERT INTO TryOnResult(id,profileId,productId,model,inputHash,photoVersion,maskVersion,status,usage,errorMessage,cacheHits)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run("analytics-ai-failure",profile.id,product.id,"test-model","hash-failure",1,1,"failed",null,"provider rejected request for private@example.test sk-secret-value-12345678",0);
  const ai=reporting.adminAIReport(admin,reporting.reportRange());
  assert.ok(ai.success>=1);assert.ok(ai.failed>=1);assert.ok(ai.cacheHits>=3);assert.ok(ai.usage.totalTokens>=20);
  const serialized=JSON.stringify(ai);
  assert.equal(serialized.includes("private@example.test"),false);assert.equal(serialized.includes("sk-secret-value"),false);
  assert.equal(serialized.includes("data/media"),false);assert.equal(ai.cost.available,false);
  content.saveSiteSettings(admin,{aiDailyLimitPerCustomer:"1"});
  assert.throws(()=>fitting.withProfileScope(profile.id,()=>fitting.ensureGenerationAvailable()),/daily virtual try-on limit/i);
});

test("audit events are searchable, non-sensitive, and administrator-only",async()=>{
  audit.writeAudit(admin.id,"ROLE_CHANGED","USER","analytics-staff",{fromRole:"CUSTOMER",toRole:"INVENTORY",email:"private@example.test",password:"hidden"});
  const events=reporting.adminAuditLog(admin,{query:"role_changed",limit:50});
  const event=events.find(row=>row.entityId==="analytics-staff");assert.ok(event);
  assert.deepEqual(event.changes,{fromRole:"CUSTOMER",toRole:"INVENTORY"});
  const staff=await store.createStaffAccount(admin,{name:"Audit Clerk",email:"audit-clerk@example.test",password:"audit-clerk-password",role:"INVENTORY"}) as {id:string};
  store.updateStaffAccount(admin,staff.id,{role:"ORDER_PROCESSING",active:false});
  const roleChange=reporting.adminAuditLog(admin,{query:"staff_account_updated",limit:50}).find(row=>row.entityId===staff.id);
  assert.deepEqual(roleChange?.changes,{fromRole:"INVENTORY",toRole:"ORDER_PROCESSING",active:false,permissionsChanged:false});
  assert.ok(reporting.adminAuditLog(admin,{query:"received",limit:50}).some(row=>row.entityType==="INVENTORY"));
  assert.throws(()=>reporting.adminAuditLog(customer),/administrator access/i);
  assert.throws(()=>reporting.adminReports(customer,reporting.reportRange()),/permission/i);
  const csv=reporting.csvText([{name:"=HYPERLINK(1)"}], ["name"]);assert.match(csv,/'=HYPERLINK/);
});
