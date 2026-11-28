import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StoreUser } from "../src/lib/store";

const dataRoot=mkdtempSync(path.join(os.tmpdir(),"fitora-promotions-test-"));
process.env.FITORA_DATA_DIR=dataRoot;process.env.FITORA_ADMIN_EMAIL="promotions-admin@example.test";process.env.FITORA_ADMIN_PASSWORD="temporary-test-admin-password";
let store!:typeof import("../src/lib/store");let promo!:typeof import("../src/lib/promotions");let database!:typeof import("../src/lib/db");let admin!:StoreUser;let customer!:StoreUser;
before(async()=>{store=await import("../src/lib/store");promo=await import("../src/lib/promotions");database=await import("../src/lib/db");store.storeDb();await store.createAdminUserFromEnvironment();
  admin=database.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?").get("promotions-admin@example.test") as StoreUser;
  customer=await store.registerCustomer("Promo Customer","promo-customer@example.test","promo-customer-password");});
after(()=>{database.db().close();for(const key of ["FITORA_ADMIN_EMAIL","FITORA_ADMIN_PASSWORD","FITORA_DATA_DIR"])delete process.env[key];if(path.resolve(dataRoot).startsWith(path.resolve(os.tmpdir())))rmSync(dataRoot,{recursive:true,force:true});});

test("admin coupon applies server-calculated discount and snapshots one redemption atomically",()=>{
  const db=database.db();const product=store.productsForShop()[0];const variant=product.variants[0];store.receiveStock(admin,variant.id,8,"coupon test stock");
  const id=promo.savePromotion(db,{name:"Launch ten",code:"launch10",kind:"PERCENT",value:10,minimumSubtotal:0,perCustomerLimit:1,active:true});
  assert.equal(promo.listPromotions(db).find(row=>row.id===id)?.uses,0);
  store.addCartItem(customer.id,variant.id,2);
  const quote=store.checkoutPromotionQuote(customer,"LAUNCH10","STANDARD");assert.equal(quote.discount,Math.floor(variant.price*2*.1));assert.equal(quote.promotion?.code,"LAUNCH10");
  const order=store.placeOrder(customer,{customerName:"Promo Customer",phone:"0771234567",addressLine1:"10 Test Road",city:"Colombo",paymentMethod:"COD",couponCode:"launch10"},"promo-order-test-0001");
  assert.equal(order.discount,quote.discount);assert.equal(order.total,order.subtotal-order.discount+order.shipping);assert.equal(order.promotion?.code,"LAUNCH10");
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM StorePromotionRedemption WHERE orderId=?").get(order.id) as {n:number}).n,1);
  store.addCartItem(customer.id,variant.id,1);
  assert.throws(()=>store.placeOrder(customer,{customerName:"Promo Customer",phone:"0771234567",addressLine1:"10 Test Road",city:"Colombo",paymentMethod:"COD",couponCode:"launch10"},"promo-order-test-0002"),/usage limit/i);
  assert.equal(promo.listPromotions(db).find(row=>row.id===id)?.uses,1);
  assert.throws(()=>store.requirePermission({...customer,role:"MANAGER"},"promotions.manage"),/permission/i);
});

test("coupon validation rejects unknown, expired, usage-limited, and product-ineligible coupons",()=>{
  const db=database.db();const product=store.productsForShop()[0];const variant=product.variants[0];store.addCartItem(customer.id,variant.id,1);
  assert.throws(()=>store.checkoutPromotionQuote(customer,"UNKNOWN","STANDARD"),/find that coupon/i);
  promo.savePromotion(db,{name:"Expired deal",code:"EXPIRED",kind:"FIXED",value:100,expiresAt:"2020-01-01T00:00:00.000Z"});
  assert.throws(()=>store.checkoutPromotionQuote(customer,"EXPIRED","STANDARD"),/expired/i);
  promo.savePromotion(db,{name:"Wrong product",code:"OTHERITEM",kind:"PERCENT",value:20,productIds:"product-does-not-match"});
  assert.throws(()=>store.checkoutPromotionQuote(customer,"OTHERITEM","STANDARD"),/doesn't apply/i);
  promo.savePromotion(db,{name:"Only one",code:"ONEUSE",kind:"FIXED",value:50,totalLimit:1});
  const first=store.placeOrder(customer,{customerName:"Promo Customer",phone:"0771234567",addressLine1:"10 Test Road",city:"Colombo",paymentMethod:"COD",couponCode:"ONEUSE"},"promo-limit-test-0001");
  assert.equal(first.discount,50);
  store.addCartItem(customer.id,variant.id,1);
  assert.throws(()=>store.checkoutPromotionQuote(customer,"ONEUSE","STANDARD"),/usage limit/i);
});

test("automatic promotions apply without stacking and free shipping is persisted",()=>{
  const db=database.db();const product=store.productsForShop()[0];const variant=product.variants[0];store.addCartItem(customer.id,variant.id,1);
  promo.savePromotion(db,{name:"Automatic ship",kind:"FREE_SHIPPING",value:0,automatic:true,active:true});
  const quote=store.checkoutPromotionQuote(customer,"","STANDARD");assert.equal(quote.promotion?.kind,"FREE_SHIPPING");assert.equal(quote.shipping,0);assert.equal(quote.total,quote.subtotal);
  const order=store.placeOrder(customer,{customerName:"Promo Customer",phone:"0771234567",addressLine1:"10 Test Road",city:"Colombo",paymentMethod:"COD"},"promo-auto-test-0001");
  assert.equal(order.shipping,0);assert.equal(order.promotion?.name,"Automatic ship");
});
