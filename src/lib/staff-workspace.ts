import { randomUUID } from "node:crypto";
import { InputError } from "./http";
import { can, requirePermission, storeDb, recordStaffActivity, type StoreUser } from "./store";
import { addNotification } from "./notifications";

export function requireStaff(user: StoreUser) {
  if (!user.active || user.role === "CUSTOMER") throw new InputError("Staff access required.", 403);
}

function managesTasks(user: StoreUser) {
  return can(user, "tasks.manage") || can(user, "staff.manage");
}

const taskSelect = `SELECT t.*, u.name AS assignee, c.name AS creator, u.active AS assigneeActive FROM StoreStaffTask t
  JOIN StoreUser u ON u.id=t.assigneeId JOIN StoreUser c ON c.id=t.creatorId`;

export function staffSummary(user: StoreUser) {
  requireStaff(user);
  const db = storeDb();
  const summary = [];
  if (can(user, "inventory.read")) summary.push({ label: "Low-stock variants", value: (inventoryReport() as { low: number }).low });
  if (can(user, "orders.read")) {
    const delivery = user.role === "DELIVERY";
    const processor = user.role === "ORDER_PROCESSING";
    const metric = db.prepare(`SELECT COUNT(*) AS count FROM StoreOrder o
      LEFT JOIN StoreOrderAssignment a ON a.orderId=o.id
      WHERE o.orderStatus!='CANCELLED' AND o.fulfillmentStatus!='DELIVERED'
      AND (?=0 OR (a.deliveryId=? AND o.fulfillmentStatus='DISPATCHED'))
      AND (?=0 OR (o.fulfillmentStatus IN ('UNFULFILLED','PICKING','PACKED') AND (o.paymentMethod='COD' OR o.paymentStatus='PAID')))`).get(Number(delivery),user.id,Number(processor)) as { count: number };
    summary.push({ label: delivery ? "Assigned deliveries" : processor ? "Orders ready to process" : "Open orders", value: metric.count });
  }
  return summary;
}

export function staffWorkspace(user: StoreUser) {
  const summary = staffSummary(user);
  const db = storeDb();
  const manager = managesTasks(user);
  const tasks = db.prepare(taskSelect + " WHERE t.assigneeId=? ORDER BY t.rowid DESC").all(user.id);
  return {
    summary,
    tasks,
    assigned: manager ? db.prepare(taskSelect + " ORDER BY t.rowid DESC").all() : [],
    staff: manager ? db.prepare(`SELECT id,name,role FROM StoreUser WHERE active=1
      AND role IN ('MANAGER','INVENTORY','ORDER_PROCESSING','SUPPORT','DELIVERY') ORDER BY name`).all() : [],
    notices: db.prepare("SELECT * FROM StoreStaffNotice WHERE userId=? ORDER BY rowid DESC LIMIT 50").all(user.id),
    reports: can(user, "reports.read") ? {
      orders: can(user, "orders.read") ? db.prepare(`SELECT count(*) AS open,
        coalesce(sum(paymentMethod='BANK_TRANSFER' AND paymentStatus='PENDING'),0) AS pendingTransfers
        FROM StoreOrder WHERE orderStatus!='CANCELLED' AND fulfillmentStatus!='DELIVERED'`).get() : null,
      inventory: can(user, "inventory.read") ? inventoryReport() : null,
    } : null,
  };
}

function inventoryReport() {
  const db = storeDb();
  const thresholds = db.prepare("SELECT 1 FROM sqlite_master WHERE name='StoreStockThreshold'").get();
  return db.prepare(`SELECT count(*) AS variants, coalesce(sum(v.onHand-v.reserved),0) AS available,
    coalesce(sum(v.onHand-v.reserved <= ${thresholds ? "coalesce(t.threshold,5)" : "5"}),0) AS low
    FROM StoreVariant v ${thresholds ? "LEFT JOIN StoreStockThreshold t ON t.variantId=v.id" : ""} WHERE v.active=1`).get();
}

export function staffAdministration(user: StoreUser) {
  requirePermission(user, "staff.manage");
  const db = storeDb();
  return {
    tasks: db.prepare(taskSelect + " ORDER BY t.rowid DESC").all(),
    activity: db.prepare(`
      SELECT a.id,a.subjectId,a.kind,a.detail,a.createdAt AS createdAt,u.name AS actor FROM StoreStaffActivity a JOIN StoreUser u ON u.id=a.actorId
      UNION ALL SELECT m.id,m.actorId,m.kind,m.reason,m.createdAt,u.name FROM StoreInventoryMovement m JOIN StoreUser u ON u.id=m.actorId
      UNION ALL SELECT h.id,h.actorId,h.kind,h.note,h.createdAt,u.name FROM StoreOrderHistory h JOIN StoreUser u ON u.id=h.actorId WHERE u.role!='CUSTOMER'
      ORDER BY 5 DESC
    `).all(),
  };
}

function field(value: unknown, max: number, min = 1) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) throw new InputError("Check the task details.");
  return value.trim();
}

export function updateWorkspace(user: StoreUser, body: Record<string, unknown>) {
  requireStaff(user);
  const db = storeDb();
  db.transaction(() => {
    if (body.action === "assign" || body.action === "reassign") {
      if (!managesTasks(user)) throw new InputError("Task management access required.", 403);
      const assignee = field(body.assigneeId, 80);
      if (!db.prepare(`SELECT 1 FROM StoreUser WHERE id=? AND active=1
        AND role IN ('MANAGER','INVENTORY','ORDER_PROCESSING','SUPPORT','DELIVERY')`).get(assignee)) {
        throw new InputError("Choose an active staff member.");
      }
      const id = body.action === "assign" ? randomUUID() : field(body.id, 80);
      let title: string;
      if (body.action === "assign") {
        title = field(body.title, 120);
        const description = field(body.description ?? "", 2000, 0);
        if (body.kind !== "WORK" && body.kind !== "ISSUE") throw new InputError("Choose a task type.");
        db.prepare("INSERT INTO StoreStaffTask(id,title,description,kind,assigneeId,creatorId) VALUES (?,?,?,?,?,?)")
          .run(id, title, description, body.kind, assignee, user.id);
      } else {
        const task = db.prepare("SELECT title,assigneeId,status FROM StoreStaffTask WHERE id=?").get(id) as
          { title: string; assigneeId: string; status: string } | undefined;
        if (!task || task.status === "DONE") throw new InputError("Choose an unfinished task.", 409);
        if (task.assigneeId === assignee) return;
        db.prepare("UPDATE StoreStaffTask SET assigneeId=?,status='OPEN',updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(assignee,id);
        title = task.title;
      }
      db.prepare("INSERT INTO StoreStaffNotice(id,userId,taskId,text) VALUES (?,?,?,?)")
        .run(randomUUID(), assignee, id, "Assigned: " + title);
      addNotification(db,assignee,"TASK_ASSIGNED","Task assigned",title,"/staff",id);
      recordStaffActivity(user.id, assignee, "TASK_ASSIGNED", title);
    } else if (body.action === "status") {
      const id = field(body.id, 80);
      const status = field(body.status, 20);
      if (!["OPEN","IN_PROGRESS","BLOCKED","DONE"].includes(status)) throw new InputError("Choose a task status.");
      const task = db.prepare("SELECT assigneeId,creatorId,title,status FROM StoreStaffTask WHERE id=?").get(id) as
        { assigneeId: string; creatorId: string; title: string; status: string } | undefined;
      if (!task || (task.assigneeId !== user.id && !managesTasks(user))) throw new InputError("Task not found.", 404);
      if (task.status === status) return;
      db.prepare("UPDATE StoreStaffTask SET status=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(status,id);
      recordStaffActivity(user.id, task.assigneeId, "TASK_STATUS", task.title + " · " + status);
      if (task.creatorId !== user.id) db.prepare("INSERT INTO StoreStaffNotice(id,userId,taskId,text) VALUES (?,?,?,?)")
        .run(randomUUID(), task.creatorId, id, task.title + " · " + status.replaceAll("_", " "));
    } else if (body.action === "read") {
      const id = field(body.id, 80);
      if (!db.prepare("UPDATE StoreStaffNotice SET readAt=coalesce(readAt,CURRENT_TIMESTAMP) WHERE id=? AND userId=?").run(id,user.id).changes) {
        throw new InputError("Notification not found.", 404);
      }
    } else throw new InputError("Choose a staff action.");
  }).immediate();
  return staffWorkspace(user);
}
