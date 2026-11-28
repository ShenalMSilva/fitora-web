import { randomUUID } from "node:crypto";
import { InputError } from "./http";
import { requirePermission, storeDb, type StoreUser } from "./store";
import type { ShippingRate } from "./checkout-shipping";
import { writeAudit } from "./audit-log";
import { isValidEmail, isValidOptionalPhone } from "./phone-validation";

const contentTypes = ["HERO", "PROMO", "COLLECTION", "CATEGORY"] as const;
const pageDefaults = [
  ["about", "About FITORA", "FITORA brings together contemporary clothing and a practical virtual fitting room. Explore versatile pieces chosen for everyday wear.", "PUBLISHED"],
  ["contact", "Contact us", "We’re here to help with orders, products and fitting questions.", "PUBLISHED"],
  ["faq", "Frequently asked questions", "How does Fit On work? Upload a clear photo in your fitting profile, choose an eligible product and request a preview.\n\nHow long does delivery take? Delivery timing depends on your location and selected shipping method.\n\nCan I return an item? Review our return policy or contact customer support.", "PUBLISHED"],
  ["delivery-policy", "Delivery policy", "Delivery methods, service areas and charges are shown at checkout before you place an order. Orders are dispatched after payment requirements are met.", "PUBLISHED"],
  ["return-policy", "Return policy", "Return requests can be submitted for eligible delivered orders from your account. Contact FITORA support if you need help with an exchange or refund.", "PUBLISHED"],
  ["terms", "Terms and conditions", "By using this website, you agree to provide accurate account and delivery information. Product availability and order totals are confirmed at checkout.", "PUBLISHED"],
  ["privacy", "Privacy policy", "FITORA uses account, order and fitting information to provide store services. Fitting photos and generated previews are stored privately with your account.", "PUBLISHED"],
] as const;
const settingDefaults: Record<string,string> = {
  storeName: "FITORA", contactEmail: "support@fitora.com", contactPhone: "", contactAddress: "Sri Lanka", currency: "LKR", logoPath: "",
  socialInstagram: "", socialFacebook: "", socialTikTok: "", returnWindowDays: "14", returnsEnabled: "1",
  returnInstructions: "Request a return from your account after delivery. Items are reviewed before refund or exchange approval.",
  announcementEnabled: "0", announcementText: "", showNewArrivals: "1", showFeaturedProducts: "1", showCollections: "1",
  aiDailyLimitPerCustomer: "0",
};

function ensure() {
  const db = storeDb();
  db.exec(`CREATE TABLE IF NOT EXISTS StoreContentMedia(
      id TEXT PRIMARY KEY,storageName TEXT NOT NULL,createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS StoreContentItem(
      id TEXT PRIMARY KEY,type TEXT NOT NULL CHECK(type IN ('HERO','PROMO','COLLECTION','CATEGORY')),
      title TEXT NOT NULL DEFAULT '',body TEXT NOT NULL DEFAULT '',imagePath TEXT NOT NULL DEFAULT '',imageAlt TEXT NOT NULL DEFAULT '',
      label TEXT NOT NULL DEFAULT '',href TEXT NOT NULL DEFAULT '',refId TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PUBLISHED')),sortOrder INTEGER NOT NULL DEFAULT 0,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS store_content_visible ON StoreContentItem(type,status,sortOrder);
    CREATE TABLE IF NOT EXISTS StoreContentPage(
      slug TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PUBLISHED')),
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS StoreSiteSetting(name TEXT PRIMARY KEY,value TEXT NOT NULL,updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
  const setting = db.prepare("INSERT OR IGNORE INTO StoreSiteSetting(name,value) VALUES (?,?)");
  db.transaction(() => {
    for (const [name,value] of Object.entries(settingDefaults)) setting.run(name,value);
    const pages = db.prepare("INSERT OR IGNORE INTO StoreContentPage(slug,title,body,status) VALUES (?,?,?,?)");
    for (const page of pageDefaults) pages.run(...page);
    const item = db.prepare(`INSERT OR IGNORE INTO StoreContentItem(id,type,title,body,imagePath,imageAlt,label,href,refId,status,sortOrder)
      VALUES (?,?,?,?,?,?,?,?,?,'PUBLISHED',?)`);
    item.run("home-hero","HERO","Everyday pieces. A better fit.","Shop tees, shirts and trousers, and see how they look on your own photo.","","Two models in neutral tailoring","Shop collection","/shop#collection","",0);
    item.run("home-collection-tees","COLLECTION","T-shirts & polos","","/src/storefront/menswear.webp","Men’s essentials","Explore","/shop?category=T-shirts#collection","T-shirts",0);
    item.run("home-collection-shirts","COLLECTION","Shirts","","/src/linen-shirt.webp","A linen shirt","Explore","/shop?category=Shirts#collection","Shirts",1);
    for (const [index,category] of ["T-shirts","Tops","Shirts","Bottoms","Women's Tops","Women's Dresses","Women's Skirts","Women's Bottoms","Women's Outerwear"].entries()) {
      const image = db.prepare("SELECT imagePath FROM Product WHERE category=? ORDER BY rowid LIMIT 1").get(category) as {imagePath:string}|undefined;
      item.run(`home-category-${index}`,"CATEGORY",category,"",image?.imagePath??"","Shop category","Shop","/shop?category="+encodeURIComponent(category)+"#collection",category,index);
    }
  })();
  return db;
}

function requireAdmin(user:StoreUser){requirePermission(user,"settings.manage");}
function text(input:unknown,max:number,label:string,required=false){
  if(typeof input!=="string")throw new InputError(`Enter a valid ${label}.`);
  const value=input.trim();if(value.length>max||(required&&value.length<1))throw new InputError(`Check the ${label} length.`);return value;
}
function siteSettings(db=ensure()){
  return Object.fromEntries((db.prepare("SELECT name,value FROM StoreSiteSetting").all() as {name:string;value:string}[]).map(row=>[row.name,row.value]));
}
function itemRows(db=ensure()){
  return db.prepare("SELECT * FROM StoreContentItem ORDER BY type,sortOrder,title").all() as ContentItem[];
}
export type ContentItem={id:string;type:typeof contentTypes[number];title:string;body:string;imagePath:string;imageAlt:string;label:string;href:string;refId:string;status:"DRAFT"|"PUBLISHED";sortOrder:number;updatedAt:string};
export type SiteSettings=Record<string,string>;
const settingLimits:Record<string,number>={storeName:80,contactEmail:254,contactPhone:10,contactAddress:240,currency:3,logoPath:300,
  socialInstagram:300,socialFacebook:300,socialTikTok:300,returnWindowDays:3,returnsEnabled:1,returnInstructions:2000,
  announcementEnabled:1,announcementText:200,showNewArrivals:1,showFeaturedProducts:1,showCollections:1,aiDailyLimitPerCustomer:3};
function validPath(value:string){return !value||value.startsWith("/src/")||/^\/api\/content-media\/[a-f0-9-]{36}$/.test(value);}
function validLink(value:string){return !value||value.startsWith("/")||/^https:\/\//i.test(value);}

export function publicSiteContent(){
  const db=ensure();const all=itemRows(db);const settings=siteSettings(db);
  const publicRows=all.filter(row=>row.status==="PUBLISHED");
  const hero=publicRows.find(row=>row.type==="HERO")??null;
  const home={hero,promos:publicRows.filter(row=>row.type==="PROMO"),collections:publicRows.filter(row=>row.type==="COLLECTION"),categories:publicRows.filter(row=>row.type==="CATEGORY")};
  const rates=db.prepare("SELECT zone,method,fee,freeFrom,active FROM StoreShippingRate ORDER BY zone,method").all() as ShippingRate[];
  return {home,settings,rates};
}
export function publicContentPage(slug:string){
  if(!/^[a-z0-9-]{1,40}$/.test(slug))throw new InputError("Page not found.",404);
  const db=ensure();const page=db.prepare("SELECT slug,title,body,status,updatedAt FROM StoreContentPage WHERE slug=? AND status='PUBLISHED'").get(slug) as
    {slug:string;title:string;body:string;status:string;updatedAt:string}|undefined;
  if(!page)throw new InputError("Page not found.",404);
  return {page,settings:siteSettings(db)};
}
export function adminContent(user:StoreUser){requireAdmin(user);const db=ensure();
  const products=db.prepare(`SELECT p.id,p.name,p.imagePath,m.featured,m.newArrival,m.published,m.archived FROM Product p JOIN StoreProductMeta m ON m.productId=p.id
    WHERE m.published=1 AND m.archived=0 ORDER BY p.name`).all();
  return {settings:siteSettings(db),items:itemRows(db),pages:db.prepare("SELECT slug,title,body,status,updatedAt FROM StoreContentPage ORDER BY slug").all(),products,
    rates:db.prepare("SELECT zone,method,fee,freeFrom,active FROM StoreShippingRate ORDER BY zone,method").all()};}

export function saveSiteSettings(user:StoreUser,input:Record<string,unknown>){requireAdmin(user);const db=ensure();const values:Record<string,string>={};
  for(const [key,max] of Object.entries(settingLimits))if(input[key]!==undefined){const value=text(input[key],max,key);
    if(key==="currency"&&value!=="LKR")throw new InputError("Only LKR pricing is currently supported by the catalogue and checkout.");
    if(["returnsEnabled","announcementEnabled","showNewArrivals","showFeaturedProducts","showCollections"].includes(key)&&! /^(0|1)$/.test(value))throw new InputError(`Choose a valid ${key} setting.`);
    if(key==="returnWindowDays"&&(!/^\d{1,3}$/.test(value)||Number(value)>365))throw new InputError("Return window must be between 0 and 365 days.");
    if(key==="aiDailyLimitPerCustomer"&&(!/^\d{1,3}$/.test(value)||Number(value)>100))throw new InputError("AI daily limit must be between 0 and 100; use 0 for unlimited.");
    if(key==="contactEmail"&&value&&!isValidEmail(value))throw new InputError("Enter a valid contact email.");
    if(key==="contactPhone"&&!isValidOptionalPhone(value))throw new InputError("Contact phone must contain exactly 10 digits.");
    if(["socialInstagram","socialFacebook","socialTikTok"].includes(key)&&value&&!/^https:\/\//i.test(value))throw new InputError("Social links must use HTTPS.");
    if(key==="logoPath"&&!validPath(value))throw new InputError("Choose a valid store logo image.");values[key]=value;}
  if(!Object.keys(values).length)return siteSettings(db);
  const put=db.prepare("INSERT INTO StoreSiteSetting(name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updatedAt=CURRENT_TIMESTAMP");
  db.transaction(()=>{for(const [key,value] of Object.entries(values))put.run(key,value);writeAudit(user.id,"STORE_SETTINGS_UPDATED","STORE","settings",{changedFields:Object.keys(values).join(", ")});}).immediate();return siteSettings(db);}

export function saveContentItem(user:StoreUser,input:Record<string,unknown>){requireAdmin(user);const db=ensure();
  const id=typeof input.id==="string"&&input.id?text(input.id,80,"content ID"):randomUUID();
  const type=input.type;const title=text(input.title,120,"content title",true);const body=text(input.body??"",3000,"content text");
  const imagePath=text(input.imagePath??"",300,"image path");const imageAlt=text(input.imageAlt??"",160,"image description");
  const label=text(input.label??"",40,"button label");const refId=text(input.refId??"",100,"reference",type==="CATEGORY"||type==="COLLECTION");
  const href=type==="CATEGORY"||type==="COLLECTION"?`/shop?category=${encodeURIComponent(refId)}#collection`:text(input.href??"",300,"link");
  const status=input.status??"DRAFT";const sortOrder=input.sortOrder??0;
  if(!contentTypes.some(item=>item===type)||!(["DRAFT","PUBLISHED"].includes(String(status)))||!Number.isInteger(sortOrder)||(sortOrder as number)<0||(sortOrder as number)>9999||!validPath(imagePath)||!validLink(href))throw new InputError("Check the content type, publication state, image, link and order.");
  if((type==="HERO"||type==="PROMO"||type==="COLLECTION"||type==="CATEGORY")&&imagePath&&imagePath.startsWith("/api/content-media/")&&!db.prepare("SELECT 1 FROM StoreContentMedia WHERE id=?").get(imagePath.split("/").at(-1)))throw new InputError("Uploaded image not found.",404);
  if(input.id){const changed=db.prepare(`UPDATE StoreContentItem SET type=?,title=?,body=?,imagePath=?,imageAlt=?,label=?,href=?,refId=?,status=?,sortOrder=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?`)
    .run(type,title,body,imagePath,imageAlt,label,href,refId,status,sortOrder,id);if(!changed.changes)throw new InputError("Content item not found.",404);}
  else db.prepare(`INSERT INTO StoreContentItem(id,type,title,body,imagePath,imageAlt,label,href,refId,status,sortOrder) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id,type,title,body,imagePath,imageAlt,label,href,refId,status,sortOrder);
  if(type==="HERO"&&status==="PUBLISHED")db.prepare("UPDATE StoreContentItem SET status='DRAFT' WHERE type='HERO' AND id<>?").run(id);
  writeAudit(user.id,"CONTENT_ITEM_SAVED",String(type),id,{changedFields:"title image status order",status:String(status)});
  return itemRows(db).find(row=>row.id===id)!;}

export function saveContentPage(user:StoreUser,input:Record<string,unknown>){requireAdmin(user);const slug=text(input.slug,40,"page name",true);
  if(!/^[a-z0-9-]+$/.test(slug))throw new InputError("Choose a valid page name.");const title=text(input.title,120,"page title",true);const body=text(input.body,12000,"page content",true);const status=input.status;
  if(status!=="DRAFT"&&status!=="PUBLISHED")throw new InputError("Choose a page publication state.");const db=ensure();
  db.prepare(`INSERT INTO StoreContentPage(slug,title,body,status) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,body=excluded.body,status=excluded.status,updatedAt=CURRENT_TIMESTAMP`).run(slug,title,body,status);
  writeAudit(user.id,"CONTENT_PAGE_SAVED","PAGE",slug,{changedFields:"title body status",status});
  return db.prepare("SELECT slug,title,body,status,updatedAt FROM StoreContentPage WHERE slug=?").get(slug);}

export function saveProductPlacement(user:StoreUser,input:Record<string,unknown>){requireAdmin(user);if(typeof input.id!=="string"||!input.id||typeof input.featured!=="boolean"||typeof input.newArrival!=="boolean")throw new InputError("Choose product placement settings.");
  const db=ensure();const result=db.prepare("UPDATE StoreProductMeta SET featured=?,newArrival=?,updatedAt=CURRENT_TIMESTAMP WHERE productId=? AND published=1 AND archived=0").run(Number(input.featured),Number(input.newArrival),input.id);
  if(!result.changes)throw new InputError("Published product not found.",404);writeAudit(user.id,"PRODUCT_PLACEMENT_UPDATED","PRODUCT",input.id,{changedFields:"featured newArrival"});return {ok:true};}

export function saveShippingRates(user:StoreUser,input:unknown){requireAdmin(user);if(!Array.isArray(input)||input.length>100)throw new InputError("Provide up to 100 shipping zones.");const db=ensure();const seen=new Set<string>();
  const rows=input.map((row:Record<string,unknown>)=>{const zone=text(row.zone,100,"shipping zone",true);const method=row.method;const fee=row.fee;const freeFrom=row.freeFrom===null||row.freeFrom===""?null:Number(row.freeFrom);const active=row.active;
    if(!["STANDARD","EXPRESS"].includes(String(method))||typeof fee!=="number"||!Number.isInteger(fee)||fee<0||fee>1000000||(freeFrom!==null&&(!Number.isInteger(freeFrom)||freeFrom<0||freeFrom>10000000))||!(typeof active==="boolean"||active===0||active===1))throw new InputError("Check each shipping zone and fee.");
    const key=`${zone.toLowerCase()}|${method}`;if(seen.has(key))throw new InputError("A zone can only have one rate per method.");seen.add(key);return {zone,method:String(method),fee,freeFrom,active:Number(active)};});
  db.transaction(()=>{const put=db.prepare(`INSERT INTO StoreShippingRate(zone,method,fee,freeFrom,active) VALUES (?,?,?,?,?) ON CONFLICT(zone,method) DO UPDATE SET fee=excluded.fee,freeFrom=excluded.freeFrom,active=excluded.active`);
    // Keep omitted rates in the database for history, but stop checkout from offering them.
    db.prepare("UPDATE StoreShippingRate SET active=0").run();
    for(const row of rows)put.run(row.zone,row.method,row.fee,row.freeFrom,row.active);
    writeAudit(user.id,"SHIPPING_SETTINGS_UPDATED","STORE","shipping",{count:rows.length});
  }).immediate();
  return db.prepare("SELECT zone,method,fee,freeFrom,active FROM StoreShippingRate ORDER BY zone,method").all();}
