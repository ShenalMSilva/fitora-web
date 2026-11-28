import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { InputError } from "./http";
import { storeDb, type StoreUser } from "./store";

export type NotificationView={id:string;kind:string;title:string;message:string;href:string;readAt:string|null;createdAt:string};
export function addNotification(db:Database.Database,userId:string,kind:string,title:string,message:string,href="",refKey?:string|null){
  if(refKey&&db.prepare("SELECT 1 FROM StoreNotification WHERE userId=? AND kind=? AND refKey=? AND readAt IS NULL").get(userId,kind,refKey))return;
  db.prepare("INSERT INTO StoreNotification(id,userId,kind,title,message,href,refKey) VALUES (?,?,?,?,?,?,?)")
    .run(randomUUID(),userId,kind,title.slice(0,100),message.slice(0,500),href.slice(0,300),refKey??null);
}
export function notifyRoles(db:Database.Database,roles:string[],kind:string,title:string,message:string,href="",refKey?:string){
  if(!roles.length)return;
  const people=db.prepare(`SELECT id FROM StoreUser WHERE active=1 AND role IN (${roles.map(()=>"?").join(",")})`).all(...roles) as {id:string}[];
  for(const person of people)addNotification(db,person.id,kind,title,message,href,refKey);
}
export function notifyLowStock(db:Database.Database,variantId:string){
  const configured=Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='StoreStockThreshold'").get());
  const row=db.prepare(`SELECT v.onHand-v.reserved AS available,${configured?"coalesce(t.threshold,5)":"5"} AS threshold,v.sku,p.name
    FROM StoreVariant v JOIN Product p ON p.id=v.productId ${configured?"LEFT JOIN StoreStockThreshold t ON t.variantId=v.id":""} WHERE v.id=?`).get(variantId) as
    {available:number;threshold:number;sku:string;name:string}|undefined;
  if(row&&row.available<=row.threshold)notifyRoles(db,["SUPER_ADMIN","ADMIN","MANAGER"],"LOW_STOCK","Low stock alert",`${row.name} · ${row.sku} has ${row.available} available.`,"/admin/inventory",variantId);
}
export function notificationList(user:StoreUser){
  if(!user.active)throw new InputError("Sign in to view notifications.",401);
  const db=storeDb();
  return {items:db.prepare(`SELECT id,kind,title,message,href,readAt,createdAt FROM StoreNotification WHERE userId=? AND kind!='REVIEW_MODERATED' ORDER BY createdAt DESC,rowid DESC LIMIT 100`).all(user.id) as NotificationView[],
    unread: (db.prepare("SELECT COUNT(*) AS total FROM StoreNotification WHERE userId=? AND kind!='REVIEW_MODERATED' AND readAt IS NULL").get(user.id) as {total:number}).total};
}
export function markNotification(user:StoreUser,id:string|"all"){
  if(!user.active)throw new InputError("Sign in to update notifications.",401);
  const db=storeDb();
  if(id==="all")db.prepare("UPDATE StoreNotification SET readAt=CURRENT_TIMESTAMP WHERE userId=? AND readAt IS NULL").run(user.id);
  else if(!db.prepare("UPDATE StoreNotification SET readAt=CURRENT_TIMESTAMP WHERE id=? AND userId=? AND readAt IS NULL").run(id,user.id).changes)
    throw new InputError("Notification not found.",404);
  return notificationList(user);
}
