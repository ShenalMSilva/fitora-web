import { randomUUID } from "node:crypto";
import type { FulfillmentQueue } from "@/components/fulfillment-panel";
import { InputError } from "./http";
import { can, checkoutRates, getOrder, requirePermission, storeDb, updateFulfillment, type StoreUser } from "./store";
import { addNotification } from "./notifications";
import { writeAudit } from "./audit-log";

const supervisor = (user: StoreUser) => ["ADMIN", "SUPER_ADMIN", "MANAGER"].includes(user.role);
const processing = "ORDER_PROCESSING";
const delivery = "DELIVERY";

function scoped(user: StoreUser) {
  requirePermission(user, "orders.read");
  return user.role === processing ? "@actor<>'' AND o.orderStatus!='CANCELLED' AND o.fulfillmentStatus IN ('UNFULFILLED','PICKING','PACKED') AND (o.paymentMethod='COD' OR o.paymentStatus='PAID')"
    : user.role === delivery ? "a.deliveryId=@actor AND o.orderStatus!='CANCELLED' AND o.fulfillmentStatus IN ('DISPATCHED','DELIVERED')"
    : "1=1";
}

const join = `FROM StoreOrder o LEFT JOIN StoreOrderAssignment a ON a.orderId=o.id
  LEFT JOIN StoreShipment s ON s.orderId=o.id LEFT JOIN StoreOrderDelivery d ON d.orderId=o.id`;

function history(id: string, includeAssignment = false) {
  return storeDb().prepare(`SELECT kind,fromStatus,toStatus,note,createdAt FROM StoreOrderHistory WHERE orderId=?
    AND (?=1 OR kind!='ASSIGNMENT') ORDER BY rowid`).all(id, Number(includeAssignment));
}
function events(id: string) {
  return storeDb().prepare("SELECT kind,note,createdAt FROM StoreShipmentEvent WHERE orderId=? ORDER BY rowid").all(id);
}
function lines(id: string) {
  return storeDb().prepare("SELECT id,productName,sku,size,color,quantity FROM StoreOrderItem WHERE orderId=?").all(id);
}

export function fulfillmentQueue(user: StoreUser, search = "", status = "", page = 1): FulfillmentQueue {
  const db = storeDb();
  const latestEvent = "(SELECT e.kind FROM StoreShipmentEvent e WHERE e.orderId=o.id ORDER BY e.rowid DESC LIMIT 1)";
  const where = `WHERE ${scoped(user)} AND (@status='' OR o.fulfillmentStatus=@status OR o.orderStatus=@status
    OR (@status IN ('OUT_FOR_DELIVERY','FAILED_ATTEMPT') AND o.fulfillmentStatus='DISPATCHED' AND ${latestEvent}=@status))
    AND (@search='' OR store_search_score(@search,o.orderNumber || ' ' || o.customerName || ' ' || coalesce(s.tracking,''),
      coalesce((SELECT group_concat(i.sku,' ') FROM StoreOrderItem i WHERE i.orderId=o.id),''))>=0)`;
  const params = { actor: user.id, status, search: search.trim().slice(0,100).toLowerCase(), offset: (page-1)*25 };
  const count = (db.prepare("SELECT count(*) AS count " + join + " " + where).get(params) as { count: number }).count;
  const orders = db.prepare(`SELECT o.id,o.orderNumber,o.orderStatus,o.fulfillmentStatus,o.paymentMethod,o.paymentStatus,
    o.customerName,o.phone,o.addressLine1,o.city,o.total,d.method AS shippingMethod,d.addressSnapshot,
    (d.proof IS NOT NULL) AS hasProof,a.processorId,a.deliveryId,s.courier,s.tracking,s.codCollectedAt,
    (SELECT name FROM StoreUser WHERE id=a.processorId) AS processor,
    (SELECT name FROM StoreUser WHERE id=a.deliveryId) AS driver ${join} ${where}
    ORDER BY ${user.role === delivery ? "(o.fulfillmentStatus='DELIVERED')," : ""} o.createdAt DESC,o.rowid DESC LIMIT 25 OFFSET @offset`).all(params) as Omit<FulfillmentQueue["orders"][number], "items" | "events" | "history">[];
  return {
    orders: orders.map(order => ({
      ...order,
      items: lines(order.id) as FulfillmentQueue["orders"][number]["items"],
      events: events(order.id) as FulfillmentQueue["orders"][number]["events"],
      history: history(order.id,true) as FulfillmentQueue["orders"][number]["history"],
    })),
    count,
    staff: (supervisor(user)
      ? db.prepare("SELECT id,name,role,deliveryRoute FROM StoreUser WHERE active=1 AND role IN (?,?) ORDER BY name").all(processing,delivery)
      : user.role === processing
        ? db.prepare("SELECT id,name,role,deliveryRoute FROM StoreUser WHERE active=1 AND role=? ORDER BY name").all(delivery)
        : []) as FulfillmentQueue["staff"],
    rates: supervisor(user) ? checkoutRates() : [],
  };
}

function field(value: unknown, max: number, min = 1) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) throw new InputError("Check the shipping or fulfillment fields.");
  return value.trim();
}

export function configureShipping(user: StoreUser, input: Record<string, unknown>) {
  requirePermission(user,"orders.process");
  if (!supervisor(user)) throw new InputError("Shipping configuration requires a manager or admin.",403);
  const zone = field(input.zone,100);
  const fee = input.fee;
  const freeFrom = input.freeFrom;
  const validMoney = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
  if ((input.method !== "STANDARD" && input.method !== "EXPRESS") || !validMoney(fee) ||
      (freeFrom !== null && !validMoney(freeFrom)) || typeof input.active !== "boolean") throw new InputError("Check the shipping rate.");
  storeDb().prepare(`INSERT INTO StoreShippingRate VALUES (?,?,?,?,?) ON CONFLICT(zone,method)
    DO UPDATE SET fee=excluded.fee,freeFrom=excluded.freeFrom,active=excluded.active`)
    .run(zone,input.method,fee as number, freeFrom as number | null,Number(input.active));
  writeAudit(user.id,"SHIPPING_RATE_UPDATED","SHIPPING",`${zone}:${String(input.method)}`,{changedFields:"fee freeFrom active",active:input.active});
}

type Order = { id: string; userId:string; orderNumber:string; orderStatus: string; fulfillmentStatus: string; paymentMethod: string; paymentStatus: string;
  processorId: string | null; deliveryId: string | null; tracking: string | null; codCollectedAt: string | null; total: number };

export function fulfillOrder(user: StoreUser, input: Record<string, unknown>) {
  const id = field(input.orderId,80);
  const db = storeDb();
  const scope = scoped(user);
  db.transaction(() => {
    const order = db.prepare(`SELECT o.*,a.processorId,a.deliveryId,s.tracking,s.codCollectedAt ${join}
      WHERE o.id=@id AND ${scope}`).get({ id, actor:user.id }) as Order | undefined;
    if (!order || order.orderStatus === "CANCELLED") throw new InputError("Order not found or cancelled.",404);
    const status = order.fulfillmentStatus;
    const action = input.action;
    function log(kind: string, note: string) {
      db.prepare("INSERT INTO StoreOrderHistory(id,orderId,actorId,kind,note) VALUES (?,?,?,?,?)")
        .run(randomUUID(),id,user.id,kind,note);
      writeAudit(user.id,"ORDER_"+kind,"ORDER",id,{kind});
    }
    function event(kind: string, note = "") {
      db.prepare("INSERT INTO StoreShipmentEvent(id,orderId,actorId,kind,note) VALUES (?,?,?,?,?)")
        .run(randomUUID(),id,user.id,kind,note);
    }
    if (action === "assign") {
      throw new InputError("Orders enter the processing queue automatically. Choose the delivery rider when creating the shipment.",409);
    }
    if (["out", "failed", "deliver"].includes(String(action))) {
      requirePermission(user,"deliveries.update");
      if (status !== "DISPATCHED" || !order.deliveryId || !order.tracking) throw new InputError("An assigned dispatched shipment is required.",409);
      const last = db.prepare("SELECT kind FROM StoreShipmentEvent WHERE orderId=? ORDER BY rowid DESC LIMIT 1").get(id) as {kind: string} | undefined;
      if (action === "out") {
        if (last?.kind === "OUT_FOR_DELIVERY") throw new InputError("Shipment is already out for delivery.",409);
        event("OUT_FOR_DELIVERY");
      } else {
        if (last?.kind !== "OUT_FOR_DELIVERY") throw new InputError("Mark the shipment out for delivery first.",409);
        if (action === "failed") {
          const note = field(input.note,300,3);
          event("FAILED_ATTEMPT",note);
        } else {
          if (order.paymentMethod === "COD" && order.paymentStatus !== "PAID") {
            if (input.collected !== true) throw new InputError("Confirm COD collection before completing delivery.",409);
            db.prepare("UPDATE StoreShipment SET codCollectedAt=CURRENT_TIMESTAMP WHERE orderId=? AND codCollectedAt IS NULL").run(id);
            db.prepare("UPDATE StoreOrder SET paymentStatus='PAID' WHERE id=?").run(id);
            addNotification(db,order.userId,"PAYMENT_UPDATE","Cash on delivery collected",`Payment for ${order.orderNumber} was recorded as collected.`,"/account?section=orders",`${id}:cod-paid`);
            log("PAYMENT","Cash on delivery collected.");
          }
          updateFulfillment(user,id,"DELIVERED");
          event("DELIVERED");
        }
      }
      return;
    }
    requirePermission(user,"orders.process");
    if (![processing,"ADMIN","SUPER_ADMIN"].includes(user.role)) throw new InputError("Processing access required.",403);
    if (action === "ship") {
      if (status !== "PACKED") throw new InputError("Pack this order before creating a shipment.",409);
      if (order.paymentMethod !== "COD" && order.paymentStatus !== "PAID") throw new InputError("Verify payment before creating a shipment.",409);
      const riderId = field(input.riderId,80);
      const rider = db.prepare("SELECT id,name,email,role,active FROM StoreUser WHERE id=? AND role=? AND active=1")
        .get(riderId,delivery) as StoreUser | undefined;
      if (!rider || !can(rider,"deliveries.update")) throw new InputError("Choose an active delivery rider.");
      if (order.tracking) throw new InputError("A shipment has already been created.",409);
      if (order.deliveryId !== rider.id) {
        db.prepare(`INSERT INTO StoreOrderAssignment(orderId,deliveryId) VALUES (?,?) ON CONFLICT(orderId)
          DO UPDATE SET deliveryId=excluded.deliveryId`).run(id,rider.id);
        log("ASSIGNMENT", delivery + ": " + rider.name);
      }
      // The reference stays internal; riders update delivery progress from their assigned queue.
      db.prepare("INSERT INTO StoreShipment(orderId,courier,tracking) VALUES (?,?,?)")
        .run(id,rider.name,"LOCAL-" + randomUUID());
      event("SHIPMENT_CREATED");
      updateFulfillment(user,id,"DISPATCHED");
      event("DISPATCHED");
      log("SHIPMENT","Shipment created.");
      return;
    }
    if (action === "pick") {
      if (order.paymentMethod !== "COD" && order.paymentStatus !== "PAID") throw new InputError("Verify payment before processing this order.",409);
      updateFulfillment(user,id,"PICKING");
    }
    else if (action === "pack") {
      if (order.paymentMethod !== "COD" && order.paymentStatus !== "PAID") throw new InputError("Verify payment before processing this order.",409);
      if (status !== "UNFULFILLED" && status !== "PICKING") throw new InputError("This order cannot be packed in its current state.",409);
      const items = lines(id) as { id: string; sku: string; size: string; color: string; quantity: number }[];
      const verified: unknown[] = Array.isArray(input.verified) ? input.verified : [];
      if (!items.length || verified.length !== items.length || items.some(item => !verified.some(value => value === item.id))) {
        throw new InputError("Verify every SKU, size, colour and quantity before packing.");
      }
      if(status === "UNFULFILLED") updateFulfillment(user,id,"PICKING");
      updateFulfillment(user,id,"PACKED");
      log("ITEMS_VERIFIED","All order lines verified against the packing list.");
    } else throw new InputError("Choose a fulfillment action.");
  }).immediate();
}

export function customerOrderDetail(userId: string, orderId: string) {
  const order = getOrder(userId,orderId);
  const db = storeDb();
  const delivery = db.prepare("SELECT method,addressSnapshot FROM StoreOrderDelivery WHERE orderId=?").get(orderId) as {method:string;addressSnapshot:string} | undefined;
  const shipment = db.prepare("SELECT courier,tracking FROM StoreShipment WHERE orderId=?").get(orderId) as {courier:string;tracking:string} | undefined;
  return { ...order, history: history(orderId), shippingMethod: delivery?.method ?? "STANDARD",
    address: delivery ? JSON.parse(delivery.addressSnapshot) : { addressLine1: order.addressLine1, city: order.city },
    shipment, events: events(orderId) };
}

export function packingOrder(user: StoreUser, orderId: string) {
  requirePermission(user,"orders.process");
  const order = storeDb().prepare(`SELECT o.userId,o.orderStatus,o.fulfillmentStatus ${join}
    WHERE o.id=@id AND ${scoped(user)}`).get({ id:orderId,actor:user.id }) as {userId:string;orderStatus:string;fulfillmentStatus:string} | undefined;
  if (!order || order.orderStatus === "CANCELLED" || !["PACKED","DISPATCHED","DELIVERED"].includes(order.fulfillmentStatus)) {
    throw new InputError("Packing slip not available.",404);
  }
  return customerOrderDetail(order.userId,orderId);
}
