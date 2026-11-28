import { randomUUID } from "node:crypto";
import { InputError } from "./http";
import { storeDb, type StoreUser } from "./store";

const safeChangeKeys = new Set([
  "fromRole","toRole","active","permissionsChanged","changedFields","sku","quantity","delta","onHandBefore","onHandAfter",
  "kind","fromStatus","toStatus","status","price","published","archived","category","discount","amount","model","count",
]);

export function ensureAuditLog(){
  const db=storeDb();
  db.exec(`CREATE TABLE IF NOT EXISTS StoreAuditLog(
    id TEXT PRIMARY KEY,actorId TEXT NOT NULL REFERENCES StoreUser(id),action TEXT NOT NULL,
    entityType TEXT NOT NULL,entityId TEXT NOT NULL,changes TEXT NOT NULL DEFAULT '{}',
    createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS store_audit_created ON StoreAuditLog(createdAt DESC);
    CREATE INDEX IF NOT EXISTS store_audit_entity ON StoreAuditLog(entityType,entityId,createdAt DESC);`);
  return db;
}

export function writeAudit(actorId:string,action:string,entityType:string,entityId:string,changes:Record<string,unknown>={}){
  const db=ensureAuditLog();
  const safe:Record<string,string|number|boolean|null>={};
  for(const [key,value] of Object.entries(changes)){
    if(!safeChangeKeys.has(key))continue;
    if(value===null||typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value))safe[key]=value as number|boolean|null;
    else if(typeof value==="string")safe[key]=value.slice(0,120);
  }
  db.prepare("INSERT INTO StoreAuditLog(id,actorId,action,entityType,entityId,changes) VALUES (?,?,?,?,?,?)")
    .run(randomUUID(),actorId,action.slice(0,80),entityType.slice(0,40),entityId.slice(0,120),JSON.stringify(safe));
}

export function requireAuditAdmin(user:StoreUser){
  if(!user.active||!(["ADMIN","SUPER_ADMIN"].includes(user.role)))throw new InputError("Administrator access required.",403);
}
