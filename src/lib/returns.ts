import { randomUUID } from "node:crypto";
import { InputError } from "./http";
import { can, storeDb, type StoreUser } from "./store";
import { addNotification,notifyRoles } from "./notifications";
import { writeAudit } from "./audit-log";

const reasons = ["SIZE_FIT","DAMAGED","WRONG_ITEM","OTHER"];
const admin = (user: StoreUser) => !!user.active && ["ADMIN","SUPER_ADMIN"].includes(user.role);
export function returnAccess(user: StoreUser) {
  return {
    review: can(user,"returns.process"),
    receive: can(user,"inventory.receive"),
    admin: admin(user),
  };
}
function database() {
  const db = storeDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS StoreReturn (
      id TEXT PRIMARY KEY, orderItemId TEXT NOT NULL REFERENCES StoreOrderItem(id),
      quantity INTEGER NOT NULL CHECK(quantity>0), reason TEXT NOT NULL, note TEXT NOT NULL,
      resolution TEXT NOT NULL CHECK(resolution IN ('REFUND','EXCHANGE')),
      exchangeVariantId TEXT REFERENCES StoreVariant(id),
      status TEXT NOT NULL CHECK(status IN ('REQUESTED','REJECTED','APPROVED','RECEIVED','INSPECTED','REFUND_APPROVED','EXCHANGE_ALLOCATED','CLOSED')),
      resellable INTEGER CHECK(resellable BETWEEN 0 AND quantity), refundEscalated INTEGER NOT NULL DEFAULT 0 CHECK(refundEscalated IN (0,1)),
      evidence BLOB CHECK(evidence IS NULL OR length(evidence)<=2097152),
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK((resolution='EXCHANGE')=(exchangeVariantId IS NOT NULL))
    );
    CREATE INDEX IF NOT EXISTS store_return_item ON StoreReturn(orderItemId);
    CREATE TABLE IF NOT EXISTS StoreReturnHistory (
      id TEXT PRIMARY KEY, returnId TEXT NOT NULL REFERENCES StoreReturn(id), actorId TEXT NOT NULL REFERENCES StoreUser(id),
      action TEXT NOT NULL, note TEXT NOT NULL, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreManualRefund (
      returnId TEXT PRIMARY KEY REFERENCES StoreReturn(id), amount INTEGER NOT NULL CHECK(amount>0),
      reference TEXT NOT NULL COLLATE NOCASE UNIQUE, actorId TEXT NOT NULL REFERENCES StoreUser(id),
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  return db;
}

function text(value: unknown, max: number, min = 1) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) throw new InputError("Check the return details.");
  return value.trim();
}
function whole(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new InputError("Enter a valid quantity.");
  return value;
}
function log(id: string, actor: string, action: string, note = "") {
  storeDb().prepare("INSERT INTO StoreReturnHistory(id,returnId,actorId,action,note) VALUES (?,?,?,?,?)")
    .run(randomUUID(),id,actor,action,note);
}
const joins = `FROM StoreReturn r JOIN StoreOrderItem i ON i.id=r.orderItemId JOIN StoreOrder o ON o.id=i.orderId
  LEFT JOIN StoreVariant v ON v.id=r.exchangeVariantId LEFT JOIN StoreManualRefund f ON f.returnId=r.id`;

function ownedOrder(user: StoreUser, orderId: string) {
  const order = database().prepare("SELECT id,orderStatus,fulfillmentStatus,paymentStatus FROM StoreOrder WHERE id=? AND userId=?")
    .get(orderId,user.id) as { id:string; orderStatus:string; fulfillmentStatus:string; paymentStatus:string } | undefined;
  if (!user.active || !order) throw new InputError("Order not found.",404);
  return order;
}
function eligible(order: ReturnType<typeof ownedOrder>) {
  if (order.orderStatus === "CANCELLED" || order.fulfillmentStatus !== "DELIVERED" || order.paymentStatus !== "PAID") return false;
  const db = database();
  const hasSettings = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='StoreSiteSetting'").get();
  const configured = hasSettings
    ? db.prepare("SELECT name,value FROM StoreSiteSetting WHERE name IN ('returnsEnabled','returnWindowDays')").all() as {name:string;value:string}[]
    : [];
  const settings = Object.fromEntries(configured.map(row=>[row.name,row.value]));
  if (settings.returnsEnabled === "0") return false;
  const days = /^\d{1,3}$/.test(settings.returnWindowDays ?? "") ? Number(settings.returnWindowDays) : 14;
  const delivered = db.prepare(`SELECT createdAt FROM StoreOrderHistory WHERE orderId=? AND kind='FULFILLMENT'
    AND toStatus='DELIVERED' ORDER BY rowid DESC LIMIT 1`).get(order.id) as {createdAt:string}|undefined;
  // Older orders may predate delivery history. Keep those eligible for backward compatibility.
  if (!delivered) return true;
  const deliveredAt = new Date(delivered.createdAt.replace(" ","T") + (/[zZ]|[+-]\d\d:\d\d$/.test(delivered.createdAt) ? "" : "Z"));
  return Number.isFinite(deliveredAt.getTime()) && Date.now() <= deliveredAt.getTime() + days*24*60*60*1000;
}
function availableQuantity(itemId: string, ordered: number) {
  const used = storeDb().prepare("SELECT coalesce(sum(quantity),0) AS count FROM StoreReturn WHERE orderItemId=? AND status!='REJECTED'")
    .get(itemId) as {count:number};
  return ordered-used.count;
}
function variants(productId: string, current: string) {
  return storeDb().prepare(`SELECT v.id,v.sku,v.size,v.color,v.onHand-v.reserved AS available FROM StoreVariant v
    JOIN StoreProductMeta m ON m.productId=v.productId WHERE v.productId=? AND v.id!=? AND v.active=1
    AND m.published=1 AND m.archived=0 ORDER BY v.size,v.color`).all(productId,current);
}
function returnRows(where: string, value?: string, includeReference = false) {
  const query = database().prepare(`SELECT r.id,r.quantity,r.reason,r.note,r.resolution,r.status,r.resellable,r.refundEscalated,r.createdAt,
    (r.evidence IS NOT NULL) AS hasEvidence,i.productName,i.sku,i.size,i.color,i.unitPrice,o.orderNumber,
    v.sku AS exchangeSku,v.size AS exchangeSize,v.color AS exchangeColor,f.amount AS refundAmount,f.createdAt AS refundRecordedAt
    ${includeReference ? ", f.reference AS refundReference" : ""}
    ${joins} ${where} ORDER BY r.rowid DESC`);
  const rows = (value === undefined ? query.all() : query.all(value)) as {id:string}[];
  const history = storeDb().prepare("SELECT action,note,createdAt FROM StoreReturnHistory WHERE returnId=? ORDER BY rowid");
  return rows.map(row => ({ ...row, history:history.all(row.id) }));
}

export function customerReturns(user: StoreUser, orderId: string) {
  const order = ownedOrder(user,orderId);
  const items = storeDb().prepare("SELECT id,productId,variantId,productName,sku,size,color,quantity FROM StoreOrderItem WHERE orderId=?")
    .all(orderId) as {id:string;productId:string;variantId:string;quantity:number}[];
  return { eligible:eligible(order), items:items.map(item => ({ ...item, returnable: availableQuantity(item.id,item.quantity),
    variants:variants(item.productId,item.variantId) })), returns:returnRows("WHERE o.id=?",orderId) };
}

export function requestReturn(user: StoreUser, orderId: string, body: Record<string,unknown>, evidence?: Buffer) {
  const id = randomUUID();
  database().transaction(() => {
    if (!eligible(ownedOrder(user,orderId))) throw new InputError("Only delivered, paid orders are eligible.",409);
    const itemId = text(body.itemId,100);
    const item = storeDb().prepare("SELECT productId,variantId,quantity,unitPrice FROM StoreOrderItem WHERE id=? AND orderId=?").get(itemId,orderId) as
      {productId:string;variantId:string;quantity:number;unitPrice:number} | undefined;
    if (!item) throw new InputError("Order item not found.",404);
    const count = whole(body.quantity,1,availableQuantity(itemId,item.quantity));
    if (body.resolution === "REFUND" && item.unitPrice <= 0) throw new InputError("This item has no refundable merchandise value.");
    if (!reasons.some(reason => reason === body.reason) || (body.resolution !== "REFUND" && body.resolution !== "EXCHANGE")) throw new InputError("Choose a reason and resolution.");
    const exchange = body.resolution === "EXCHANGE" ? text(body.exchangeVariantId,200) : null;
    if (exchange && !variants(item.productId,item.variantId).some(row => (row as {id:string}).id === exchange)) throw new InputError("Choose another size or colour of the original product.");
    storeDb().prepare(`INSERT INTO StoreReturn(id,orderItemId,quantity,reason,note,resolution,exchangeVariantId,status,evidence)
      VALUES (?,?,?,?,?,?,?,'REQUESTED',?)`).run(id,itemId,count,body.reason as string,text(body.note ?? "",500,0),body.resolution,exchange,evidence ?? null);
    log(id,user.id,"REQUESTED");
    addNotification(storeDb(),user.id,"RETURN_UPDATE","Return request submitted","Your return or exchange request is under review.","/account?section=orders",id);
    notifyRoles(storeDb(),["SUPER_ADMIN","ADMIN","MANAGER","SUPPORT"],"RETURN_UPDATE","Return request needs review","A customer submitted a return or exchange request.","/staff/returns",id);
  }).immediate();
  return id;
}

export function staffReturns(user: StoreUser) {
  const access = returnAccess(user);
  if (!access.review && !access.receive && !access.admin) throw new InputError("Returns access required.",403);
  return { access, returns:returnRows(access.review || access.admin ? "" : "WHERE r.status NOT IN ('REQUESTED','REJECTED')", undefined, access.admin) };
}

type Row = { status:string; quantity:number; refundEscalated:number; resolution:string; orderId:string; variantId:string;
  exchangeVariantId:string|null; unitPrice:number; paymentStatus:string; orderStatus:string };

export function advanceReturn(user: StoreUser, id: string, body: Record<string,unknown>) {
  const access = returnAccess(user);
  if (!Object.values(access).some(Boolean)) throw new InputError("Returns access required.",403);
  const db = database();
  db.transaction(() => {
    const row = db.prepare(`SELECT r.*,o.id AS orderId,o.paymentStatus,o.orderStatus,i.variantId,i.unitPrice ${joins} WHERE r.id=?`).get(id) as Row | undefined;
    if (!row || row.orderStatus === "CANCELLED") throw new InputError("Return not found.",404);
    const action = body.action;
    function allow(permission: boolean, status: string, resolution?: string) {
      if (!permission) throw new InputError("You do not have permission for this return action.",403);
      if (row!.status !== status || (resolution && row!.resolution !== resolution)) throw new InputError("This return cannot move to that step.",409);
    }
    function move(status: string, note = "") {
      db.prepare("UPDATE StoreReturn SET status=? WHERE id=?").run(status,id);
      log(id,user.id,status,note);
      writeAudit(user.id,"RETURN_STATUS_CHANGED","RETURN",id,{fromStatus:row!.status,toStatus:status});
      const owner=db.prepare(`SELECT o.userId,o.orderNumber,i.productName ${joins} WHERE r.id=?`).get(id) as {userId:string;orderNumber:string;productName:string};
      const kind=status.includes("REFUND")?"REFUND_UPDATE":"RETURN_UPDATE";
      addNotification(db,owner.userId,kind,kind==="REFUND_UPDATE"?"Refund request updated":"Return request updated",`${owner.productName} · order ${owner.orderNumber}: ${status.toLowerCase().replaceAll("_"," ")}.`,"/account?section=orders",id);
    }
    function movement(variantId: string, kind: string, count: number, reason: string) {
      const movementId=randomUUID();
      db.prepare(`INSERT INTO StoreInventoryMovement(id,variantId,actorId,kind,quantity,reason,referenceId)
        VALUES (?,?,?,?,?,?,?)`).run(movementId,variantId,user.id,kind,count,reason,id);
      const sku=(db.prepare("SELECT sku FROM StoreVariant WHERE id=?").get(variantId) as {sku:string}|undefined)?.sku??"";
      writeAudit(user.id,kind,"INVENTORY",movementId,{sku,quantity:count,kind});
    }
    function refundableAmount() {
      const amount = row!.unitPrice * row!.quantity;
      const balance = db.prepare(`SELECT o.subtotal-o.discount-coalesce((
        SELECT sum(f.amount) FROM StoreManualRefund f JOIN StoreReturn r ON r.id=f.returnId
        JOIN StoreOrderItem i ON i.id=r.orderItemId WHERE i.orderId=o.id
      ),0) AS remaining FROM StoreOrder o WHERE o.id=?`).get(row!.orderId) as {remaining:number};
      if (amount <= 0 || amount > balance.remaining) throw new InputError("This refund exceeds the remaining merchandise payment.",409);
      return amount;
    }
    if (action === "approve" || action === "reject") {
      allow(access.review,"REQUESTED");
      move(action === "approve" ? "APPROVED" : "REJECTED",text(body.note,500,3));
    } else if (action === "receive") {
      allow(access.receive,"APPROVED");
      move("RECEIVED",text(body.note ?? "",500,0));
    } else if (action === "inspect") {
      allow(access.receive,"RECEIVED");
      const resellable = whole(body.resellable,0,row.quantity);
      const note = text(body.note,500,3);
      if (resellable) {
        db.prepare("UPDATE StoreVariant SET onHand=onHand+? WHERE id=?").run(resellable,row.variantId);
        movement(row.variantId,"RETURN_RESTOCKED",resellable,note);
      }
      if (resellable < row.quantity) movement(row.variantId,"RETURN_DAMAGED",row.quantity-resellable,"Excluded from sellable stock. " + note);
      db.prepare("UPDATE StoreReturn SET resellable=? WHERE id=?").run(resellable,id);
      move("INSPECTED",note);
    } else if (action === "escalate") {
      allow(access.review,"INSPECTED","REFUND");
      if (row.refundEscalated) throw new InputError("Refund already escalated.",409);
      db.prepare("UPDATE StoreReturn SET refundEscalated=1 WHERE id=?").run(id);
      log(id,user.id,"REFUND_ESCALATED",text(body.note,500,3));
      notifyRoles(db,["SUPER_ADMIN","ADMIN"],"REFUND_UPDATE","Refund approval required","A return refund request was escalated for review.","/staff/returns",id);
    } else if (action === "approveRefund") {
      allow(access.admin,"INSPECTED","REFUND");
      if (!row.refundEscalated || row.paymentStatus !== "PAID") throw new InputError("An escalated return with confirmed payment is required.",409);
      refundableAmount();
      move("REFUND_APPROVED",text(body.note,500,3));
    } else if (action === "recordRefund") {
      allow(access.admin,"REFUND_APPROVED","REFUND");
      if (body.confirmed !== true) throw new InputError("Confirm the external manual refund before recording it.");
      const reference = text(body.reference,150,3);
      if (db.prepare("SELECT 1 FROM StoreManualRefund WHERE reference=?").get(reference)) throw new InputError("This refund reference is already recorded.",409);
      db.prepare("INSERT INTO StoreManualRefund(returnId,amount,reference,actorId) VALUES (?,?,?,?)")
        .run(id,refundableAmount(),reference,user.id);
      writeAudit(user.id,"REFUND_RECORDED","RETURN",id,{amount:refundableAmount(),toStatus:"CLOSED"});
      move("CLOSED","Manual refund recorded by admin.");
    } else if (action === "authorizeExchange") {
      allow(access.admin,"INSPECTED","EXCHANGE");
      const changed = db.prepare(`UPDATE StoreVariant SET reserved=reserved+? WHERE id=? AND active=1 AND onHand-reserved>=?
        AND EXISTS(SELECT 1 FROM StoreProductMeta m WHERE m.productId=StoreVariant.productId AND m.published=1 AND m.archived=0)`)
        .run(row.quantity,row.exchangeVariantId,row.quantity);
      if (!changed.changes) throw new InputError("Replacement stock is unavailable.",409);
      move("EXCHANGE_ALLOCATED",text(body.note,500,3));
    } else if (action === "issueExchange") {
      allow(access.receive,"EXCHANGE_ALLOCATED","EXCHANGE");
      const changed = db.prepare("UPDATE StoreVariant SET onHand=onHand-?,reserved=reserved-? WHERE id=? AND reserved>=?")
        .run(row.quantity,row.quantity,row.exchangeVariantId,row.quantity);
      if (!changed.changes) throw new InputError("Replacement reservation could not be issued.",409);
      movement(row.exchangeVariantId!,"EXCHANGE_ISSUED",-row.quantity,"Replacement issued.");
      move("CLOSED","Replacement issued.");
    } else throw new InputError("Choose a return action.");
  }).immediate();
}

export function returnEvidence(user: StoreUser, id: string) {
  const access = returnAccess(user);
  const row = database().prepare(`SELECT r.evidence,o.userId ${joins} WHERE r.id=?`).get(id) as { evidence:Buffer|null;userId:string } | undefined;
  if (!user.active || !row?.evidence || !(row.userId === user.id || access.review || access.admin)) throw new InputError("Evidence not found.",404);
  return row.evidence;
}
