import assert from "node:assert/strict";
import { after,before,test } from "node:test";
import { mkdtempSync,rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StoreUser } from "../src/lib/store";
const root=mkdtempSync(path.join(os.tmpdir(),"fitora-content-test-"));process.env.FITORA_DATA_DIR=root;process.env.FITORA_ADMIN_EMAIL="content-admin@example.test";process.env.FITORA_ADMIN_PASSWORD="temporary-content-admin-password";
let store!:typeof import("../src/lib/store");let dbmod!:typeof import("../src/lib/db");let content!:typeof import("../src/lib/site-content");let admin!:StoreUser;let customer!:StoreUser;
before(async()=>{store=await import("../src/lib/store");dbmod=await import("../src/lib/db");content=await import("../src/lib/site-content");store.storeDb();await store.createAdminUserFromEnvironment();admin=dbmod.db().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?").get(process.env.FITORA_ADMIN_EMAIL) as StoreUser;customer=await store.registerCustomer("Content Customer","content-customer@example.test","temporary-content-customer-password");});
after(()=>{dbmod.db().close();for(const key of ["FITORA_ADMIN_EMAIL","FITORA_ADMIN_PASSWORD","FITORA_DATA_DIR"])delete process.env[key];if(path.resolve(root).startsWith(path.resolve(os.tmpdir())))rmSync(root,{recursive:true,force:true});});

test("published banner updates the homepage projection and drafts stay private",()=>{
 const hero=content.adminContent(admin).items.find(row=>row.type==="HERO")!;
 content.saveContentItem(admin,{...hero,title:"Spring arrivals\nMade to move",status:"PUBLISHED"});
 assert.equal(content.publicSiteContent().home.hero?.title,"Spring arrivals\nMade to move");
 const draft=content.saveContentItem(admin,{type:"PROMO",title:"Private draft",body:"Not ready",status:"DRAFT",sortOrder:3});
 assert.ok(content.adminContent(admin).items.some(row=>row.id===draft.id));assert.ok(!content.publicSiteContent().home.promos.some(row=>row.id===draft.id));
 content.saveContentItem(admin,{...draft,status:"PUBLISHED",title:"Weekend edit"});assert.equal(content.publicSiteContent().home.promos[0].title,"Weekend edit");
 assert.throws(()=>content.saveContentItem(customer,{...hero,title:"Unauthorized"}),/permission/i);
});

test("store details publish to footer/contact and page drafts do not leak",()=>{
 content.saveSiteSettings(admin,{storeName:"FITORA Colombo",contactEmail:"hello@example.test",contactPhone:"0771234567",contactAddress:"Colombo, Sri Lanka",currency:"LKR",socialInstagram:"https://instagram.com/fitora"});
 const site=content.publicSiteContent();assert.equal(site.settings.storeName,"FITORA Colombo");assert.equal(site.settings.contactEmail,"hello@example.test");
 assert.equal(content.publicContentPage("contact").settings.contactAddress,"Colombo, Sri Lanka");
 content.saveContentPage(admin,{slug:"faq",title:"Help centre",body:"New public answers",status:"DRAFT"});assert.throws(()=>content.publicContentPage("faq"),/Page not found/i);
 content.saveContentPage(admin,{slug:"faq",title:"Help centre",body:"New public answers",status:"PUBLISHED"});assert.equal(content.publicContentPage("faq").page.title,"Help centre");
 assert.throws(()=>content.saveSiteSettings(customer,{storeName:"Intruder"}),/permission/i);
});

test("shipping and homepage product placement update existing settings tables",()=>{
 const rates=content.saveShippingRates(admin,[
  {zone:"*",method:"STANDARD",fee:500,freeFrom:10000,active:true},
  {zone:"*",method:"EXPRESS",fee:1000,freeFrom:null,active:true},
 ]) as {active:number;method:string}[];assert.equal(rates.length,2);assert.equal(rates.every(row=>row.active===1),true);
 const disabled=content.saveShippingRates(admin,[{zone:"*",method:"STANDARD",fee:500,freeFrom:10000,active:false}]);
 assert.equal(disabled.length,2);assert.equal((disabled as {active:number;method:string}[]).find(row=>row.method==="EXPRESS")?.active,0);
 const product=store.productsForShop()[0];content.saveProductPlacement(admin,{id:product.id,featured:true,newArrival:true});
 const updated=store.productsForShop().find(row=>row.id===product.id)!;assert.equal(updated.featured,true);assert.equal(updated.newArrival,true);
});
