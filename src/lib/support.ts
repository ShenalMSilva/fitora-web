import { randomUUID } from "node:crypto";
import { InputError } from "./http";
import { addNotification, notifyRoles } from "./notifications";
import { requirePermission, storeDb, type StoreUser } from "./store";

const categories=["ORDER","PAYMENT","PRODUCT","DELIVERY","RETURN","ACCOUNT","OTHER"] as const;
const priorities=["LOW","NORMAL","HIGH","URGENT"] as const;
const statuses=["OPEN","IN_PROGRESS","WAITING_CUSTOMER","ESCALATED","RESOLVED","CLOSED"] as const;
function database(){const db=storeDb();db.exec(`CREATE TABLE IF NOT EXISTS StoreSupportTicket(
  id TEXT PRIMARY KEY,userId TEXT NOT NULL REFERENCES StoreUser(id),orderId TEXT REFERENCES StoreOrder(id),category TEXT NOT NULL,
  subject TEXT NOT NULL,priority TEXT NOT NULL CHECK(priority IN ('LOW','NORMAL','HIGH','URGENT')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','WAITING_CUSTOMER','ESCALATED','RESOLVED','CLOSED')),
  assigneeId TEXT REFERENCES StoreUser(id),createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX IF NOT EXISTS store_support_owner ON StoreSupportTicket(userId,updatedAt DESC);
  CREATE INDEX IF NOT EXISTS store_support_queue ON StoreSupportTicket(status,priority,updatedAt DESC);
  CREATE TABLE IF NOT EXISTS StoreSupportEntry(id TEXT PRIMARY KEY,ticketId TEXT NOT NULL REFERENCES StoreSupportTicket(id) ON DELETE CASCADE,
  actorId TEXT NOT NULL REFERENCES StoreUser(id),kind TEXT NOT NULL CHECK(kind IN ('MESSAGE','STATUS','ASSIGNED','ESCALATED')),
  body TEXT NOT NULL DEFAULT '',fromStatus TEXT NOT NULL DEFAULT '',toStatus TEXT NOT NULL DEFAULT '',createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);return db;}
function staff(user:StoreUser){if(!user.active)throw new InputError("Sign in to continue.",401);if(user.role!=="CUSTOMER")requirePermission(user,"support.manage");}
function shape(db:ReturnType<typeof database>,rows:{id:string}[],viewer:StoreUser){return rows.map(row=>({...row,
  customer:db.prepare("SELECT name,email FROM StoreUser WHERE id=(SELECT userId FROM StoreSupportTicket WHERE id=?)").get(row.id),
  assignee:db.prepare("SELECT name FROM StoreUser WHERE id=(SELECT assigneeId FROM StoreSupportTicket WHERE id=?)").get(row.id),
  entries:(db.prepare(`SELECT e.id,e.kind,e.body,e.fromStatus,e.toStatus,e.createdAt,u.name AS author FROM StoreSupportEntry e JOIN StoreUser u ON u.id=e.actorId WHERE e.ticketId=? ORDER BY e.createdAt,e.rowid`).all(row.id) as {id:string;kind:string;body:string;fromStatus:string;toStatus:string;createdAt:string;author:string}[]).map(entry=>{
    let body=entry.body;
    if(entry.kind==="ASSIGNED"&&body.startsWith("Assigned to ")){
      const assignedId=body.slice("Assigned to ".length);
      const assignedName=(db.prepare("SELECT name FROM StoreUser WHERE id=?").get(assignedId) as {name:string}|undefined)?.name;
      if(assignedName)body=`Assigned to ${assignedName}`;
    }
    if(viewer.role==="CUSTOMER"&&entry.kind==="STATUS")body="";
    return {...entry,body};
  })}));}
export function supportTickets(user:StoreUser){staff(user);const db=database();const rows=user.role==="CUSTOMER"?
  db.prepare("SELECT * FROM StoreSupportTicket WHERE userId=? ORDER BY updatedAt DESC LIMIT 100").all(user.id):
  db.prepare("SELECT * FROM StoreSupportTicket ORDER BY CASE status WHEN 'ESCALATED' THEN 0 WHEN 'OPEN' THEN 1 ELSE 2 END,updatedAt DESC LIMIT 300").all();
  return {tickets:shape(db,rows as {id:string}[],user),assignees:user.role==="CUSTOMER"?[]:db.prepare("SELECT id,name,role FROM StoreUser WHERE active=1 AND role IN ('ADMIN','SUPER_ADMIN','MANAGER','SUPPORT') ORDER BY name").all()};}
function value(input:unknown,max:number,min=1){if(typeof input!=="string"||input.trim().length<min||input.trim().length>max)throw new InputError("Check the support request details.");return input.trim();}
export function createSupportTicket(user:StoreUser,input:Record<string,unknown>){if(!user.active||user.role!=="CUSTOMER")throw new InputError("Customer account required.",403);
  if(!categories.some(item=>item===input.category)||!priorities.some(item=>item===input.priority))throw new InputError("Choose a support category and priority.");
  const subject=value(input.subject,120,4);const body=value(input.message,3000,10);const db=database();const id=randomUUID();let orderId:string|null=null;
  if(input.orderId){if(typeof input.orderId!=="string"||!db.prepare("SELECT 1 FROM StoreOrder WHERE id=? AND userId=?").get(input.orderId,user.id))throw new InputError("Choose one of your orders.",404);orderId=input.orderId;}
  db.transaction(()=>{db.prepare("INSERT INTO StoreSupportTicket(id,userId,orderId,category,subject,priority) VALUES (?,?,?,?,?,?)").run(id,user.id,orderId,input.category,subject,input.priority);
    db.prepare("INSERT INTO StoreSupportEntry(id,ticketId,actorId,kind,body) VALUES (?,?,?,'MESSAGE',?)").run(randomUUID(),id,user.id,body);
    addNotification(db,user.id,"SUPPORT_REPLY","Support request received",`FITORA support received “${subject}”.`,`/account/support`,id);
    notifyRoles(db,["ADMIN","SUPER_ADMIN","MANAGER","SUPPORT"],"SUPPORT_TICKET","New support request",subject,"/staff/support",id);
  }).immediate();return id;}
export function updateSupportTicket(user:StoreUser,id:string,input:Record<string,unknown>){staff(user);const db=database();const ticket=db.prepare("SELECT * FROM StoreSupportTicket WHERE id=?").get(id) as
  {id:string;userId:string;status:string;subject:string;assigneeId:string|null}|undefined;
  if(!ticket||(user.role==="CUSTOMER"&&ticket.userId!==user.id))throw new InputError("Support request not found.",404);
  if(input.action==="reply"){
    if(user.role==="CUSTOMER"&&["RESOLVED","CLOSED"].includes(ticket.status))throw new InputError("This support request is closed.",409);
    const body=value(input.message,3000,2);const otherId=user.role==="CUSTOMER"?(ticket.assigneeId??(db.prepare("SELECT id FROM StoreUser WHERE role IN ('ADMIN','SUPER_ADMIN','MANAGER','SUPPORT') AND active=1 ORDER BY CASE role WHEN 'SUPPORT' THEN 0 ELSE 1 END LIMIT 1").get() as {id:string}|undefined)?.id):ticket.userId;
    db.transaction(()=>{db.prepare("INSERT INTO StoreSupportEntry(id,ticketId,actorId,kind,body) VALUES (?,?,?,'MESSAGE',?)").run(randomUUID(),id,user.id,body);
      const status=user.role==="CUSTOMER"?"OPEN":"WAITING_CUSTOMER";db.prepare("UPDATE StoreSupportTicket SET status=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(status,id);
      db.prepare("INSERT INTO StoreSupportEntry(id,ticketId,actorId,kind,fromStatus,toStatus) VALUES (?,?,?,'STATUS',?,?)").run(randomUUID(),id,user.id,ticket.status,status);
      if(otherId)addNotification(db,otherId,"SUPPORT_REPLY","Support reply",user.role==="CUSTOMER"?`Customer replied to “${ticket.subject}”.`:`FITORA support replied to “${ticket.subject}”.`,user.role==="CUSTOMER"?"/staff/support":"/account",id);
    }).immediate();
  }else{
    requirePermission(user,"support.manage");
    if(input.action==="assign"){
      const assignee=value(input.assigneeId,80);const assignedTo=db.prepare("SELECT name FROM StoreUser WHERE id=? AND active=1 AND role IN ('ADMIN','SUPER_ADMIN','MANAGER','SUPPORT')").get(assignee) as {name:string}|undefined;if(!assignedTo)throw new InputError("Choose active support staff.");
      db.transaction(()=>{db.prepare("UPDATE StoreSupportTicket SET assigneeId=?,status='IN_PROGRESS',updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(assignee,id);
        db.prepare("INSERT INTO StoreSupportEntry(id,ticketId,actorId,kind,body) VALUES (?,?,?,'ASSIGNED',?)").run(randomUUID(),id,user.id,`Assigned to ${assignedTo.name}`);
        addNotification(db,assignee,"SUPPORT_TICKET","Support request assigned",ticket.subject,"/staff/support",id);}).immediate();
    }else if(input.action==="status"||input.action==="escalate"){
      const next=input.action==="escalate"?"ESCALATED":input.status;if(!statuses.some(status=>status===next))throw new InputError("Choose a valid ticket status.");
      if(ticket.status==="CLOSED"||ticket.status==="RESOLVED"&&next==="IN_PROGRESS")throw new InputError("Reopen this request by replying first.",409);
      const note=typeof input.note==="string"?input.note.trim().slice(0,500):"";
      db.transaction(()=>{db.prepare("UPDATE StoreSupportTicket SET status=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(next,id);
        db.prepare("INSERT INTO StoreSupportEntry(id,ticketId,actorId,kind,body,fromStatus,toStatus) VALUES (?,?,?,?,?,?,?)").run(randomUUID(),id,user.id,input.action==="escalate"?"ESCALATED":"STATUS",note,ticket.status,next);
        addNotification(db,ticket.userId,"SUPPORT_REPLY","Support request updated",`“${ticket.subject}” is now ${String(next).toLowerCase().replaceAll("_"," ")}.`,"/account",id);}).immediate();
    }else throw new InputError("Choose a support action.");
  }
  return supportTickets(user);
}
