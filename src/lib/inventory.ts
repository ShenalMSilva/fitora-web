import { randomUUID } from "node:crypto";
import { InputError } from "./http";
import { inventoryList, requirePermission, storeDb, type StoreUser } from "./store";
import { notifyLowStock } from "./notifications";
import { writeAudit } from "./audit-log";
import { isValidEmail, isValidOptionalPhone } from "./phone-validation";

function database() {
  const db = storeDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS StoreStockThreshold (
      variantId TEXT PRIMARY KEY REFERENCES StoreVariant(id), threshold INTEGER NOT NULL CHECK(threshold BETWEEN 0 AND 10000)
    );
    CREATE TABLE IF NOT EXISTS StoreSupplier (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, contact TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
      active INTEGER NOT NULL CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS StorePurchaseOrder (
      id TEXT PRIMARY KEY, supplierId TEXT NOT NULL REFERENCES StoreSupplier(id), expected TEXT NOT NULL,
      actorId TEXT NOT NULL REFERENCES StoreUser(id), createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StorePurchaseLine (
      orderId TEXT REFERENCES StorePurchaseOrder(id), variantId TEXT REFERENCES StoreVariant(id),
      ordered INTEGER NOT NULL CHECK(ordered BETWEEN 1 AND 10000),
      good INTEGER NOT NULL DEFAULT 0 CHECK(good >= 0), damaged INTEGER NOT NULL DEFAULT 0 CHECK(damaged >= 0),
      CHECK(good + damaged <= ordered), PRIMARY KEY(orderId,variantId)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS StoreStockRequest (
      id TEXT PRIMARY KEY, actorId TEXT NOT NULL REFERENCES StoreUser(id), payload TEXT NOT NULL
    );
  `);
  return db;
}

export function inventoryOperations() {
  const db = database();
  const thresholds = new Map((db.prepare("SELECT * FROM StoreStockThreshold").all() as { variantId: string; threshold: number }[])
    .map(row => [row.variantId, row.threshold]));
  return {
    inventory: inventoryList().map(row => ({ ...row, threshold: thresholds.get(row.id) ?? 5, low: row.available <= (thresholds.get(row.id) ?? 5) })),
    suppliers: db.prepare("SELECT * FROM StoreSupplier ORDER BY name").all(),
    orders: db.prepare(`SELECT o.*, s.name AS supplier FROM StorePurchaseOrder o JOIN StoreSupplier s ON s.id=o.supplierId ORDER BY o.rowid DESC`).all(),
    lines: db.prepare(`SELECT l.*, v.sku FROM StorePurchaseLine l JOIN StoreVariant v ON v.id=l.variantId ORDER BY v.sku`).all(),
    movements: db.prepare(`SELECT m.*, v.sku, u.name AS actor FROM StoreInventoryMovement m
      JOIN StoreVariant v ON v.id=m.variantId LEFT JOIN StoreUser u ON u.id=m.actorId ORDER BY m.rowid DESC`).all(),
  };
}

function field(value: unknown, max: number, min = 1) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) throw new InputError("Check the required fields.");
  return value.trim();
}

function quantity(value: unknown, min = 0) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > 10000) throw new InputError("Enter a valid whole quantity.");
  return value;
}

export function mutateInventory(user: StoreUser, input: Record<string, unknown>) {
  requirePermission(user, "inventory.read");
  const action = input.action;
  const receiving = action === "receive" || action === "receipt";
  if (receiving) requirePermission(user, "inventory.receive");
  else if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") throw new InputError("Administrator access required.", 403);

  const db = database();
  db.transaction(() => {
    const id = field(input.requestId, 80);
    const payload = JSON.stringify(input);
    const previous = db.prepare("SELECT actorId,payload FROM StoreStockRequest WHERE id=?").get(id) as
      { actorId: string; payload: string } | undefined;
    if (previous) {
      if (previous.actorId !== user.id || previous.payload !== payload) throw new InputError("Request ID was already used.", 409);
      return;
    }
    db.prepare("INSERT INTO StoreStockRequest VALUES (?,?,?)").run(id, user.id, payload);

    function movement(variant: string, kind: string, delta: number, reason: string, reference = id) {
      const movementId=randomUUID();
      db.prepare(`INSERT INTO StoreInventoryMovement(id,variantId,actorId,kind,quantity,reason,referenceId)
        VALUES (?,?,?,?,?,?,?)`).run(movementId, variant, user.id, kind, delta, reason, reference);
      writeAudit(user.id,kind,"INVENTORY",movementId,{sku:(db.prepare("SELECT sku FROM StoreVariant WHERE id=?").get(variant) as {sku:string}|undefined)?.sku??"",quantity:delta,kind});
    }

    function stock(variant: string, delta: number) {
      const before=db.prepare("SELECT onHand-reserved AS available FROM StoreVariant WHERE id=?").get(variant) as {available:number}|undefined;
      const result = db.prepare("UPDATE StoreVariant SET onHand=onHand+? WHERE id=? AND onHand+?>=reserved").run(delta, variant, delta);
      if (!result.changes) throw new InputError("Variant missing or adjustment would consume reserved stock.", 409);
      if(delta<0&&before)notifyLowStock(db,variant);
    }

    if (action === "supplier") {
      if (typeof input.active !== "boolean") throw new InputError("Choose a supplier status.");
      const values = [field(input.name, 120), field(input.contact, 120, 0), field(input.email, 254, 0), field(input.phone, 40, 0), Number(input.active)];
      if (values[2] && !isValidEmail(values[2])) throw new InputError("Enter a valid supplier email address.");
      if (!isValidOptionalPhone(values[3])) throw new InputError("Supplier phone must contain exactly 10 digits.");
      if (input.id) {
        if (!db.prepare("UPDATE StoreSupplier SET name=?,contact=?,email=?,phone=?,active=? WHERE id=?").run(...values, field(input.id, 80)).changes)
          throw new InputError("Supplier not found.", 404);
        writeAudit(user.id,"SUPPLIER_UPDATED","SUPPLIER",field(input.id,80),{active:input.active});
      } else {const supplierId=randomUUID();db.prepare("INSERT INTO StoreSupplier VALUES (?,?,?,?,?,?)").run(supplierId, ...values);writeAudit(user.id,"SUPPLIER_CREATED","SUPPLIER",supplierId,{active:input.active});}
    } else if (action === "deleteSupplier") {
      const supplier = field(input.id, 80);
      if (db.prepare("SELECT 1 FROM StorePurchaseOrder WHERE supplierId=?").get(supplier)) throw new InputError("Deactivate suppliers with purchase order history.", 409);
      if (!db.prepare("DELETE FROM StoreSupplier WHERE id=?").run(supplier).changes) throw new InputError("Supplier not found.", 404);
      writeAudit(user.id,"SUPPLIER_DELETED","SUPPLIER",supplier);
    } else if (action === "order") {
      const supplier = field(input.supplierId, 80);
      const expected = field(input.expected, 10, 10);
      const date = new Date(expected + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expected) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== expected) throw new InputError("Enter a valid delivery date.");
      if (!db.prepare("SELECT 1 FROM StoreSupplier WHERE id=? AND active=1").get(supplier)) throw new InputError("Choose an active supplier.");
      if (!Array.isArray(input.lines) || !input.lines.length || input.lines.length > 100) throw new InputError("Add 1 to 100 different variants.");
      db.prepare("INSERT INTO StorePurchaseOrder(id,supplierId,expected,actorId) VALUES (?,?,?,?)").run(id, supplier, expected, user.id);
      const seen = new Set<string>();
      for (const line of input.lines) {
        const variant = field(line?.variantId, 200);
        if (seen.has(variant) || !db.prepare("SELECT 1 FROM StoreVariant WHERE id=? AND active=1").get(variant)) throw new InputError("Choose distinct active variants.");
        seen.add(variant);
        db.prepare("INSERT INTO StorePurchaseLine(orderId,variantId,ordered) VALUES (?,?,?)").run(id, variant, quantity(line.quantity, 1));
      }
      writeAudit(user.id,"PURCHASE_ORDER_CREATED","PURCHASE_ORDER",id,{count:input.lines.length});
    } else {
      const variant = field(input.variantId, 200);
      if (!db.prepare("SELECT 1 FROM StoreVariant WHERE id=?").get(variant)) throw new InputError("Variant not found.", 404);
      if (action === "threshold") {
        db.prepare("INSERT INTO StoreStockThreshold VALUES (?,?) ON CONFLICT(variantId) DO UPDATE SET threshold=excluded.threshold")
          .run(variant, quantity(input.quantity));
        writeAudit(user.id,"LOW_STOCK_THRESHOLD_UPDATED","INVENTORY",variant,{quantity:input.quantity as number});
      } else if (action === "receipt") {
        const order = field(input.orderId, 80);
        const good = quantity(input.good);
        const damaged = quantity(input.damaged);
        if (!good && !damaged) throw new InputError("Enter a received or damaged quantity.");
        const changed = db.prepare(`UPDATE StorePurchaseLine SET good=good+?,damaged=damaged+?
          WHERE orderId=? AND variantId=? AND good+damaged+?<=ordered`).run(good, damaged, order, variant, good + damaged);
        if (!changed.changes) throw new InputError("Receipt exceeds the outstanding quantity or the line is missing.", 409);
        if (good) {
          stock(variant, good);
          movement(variant, "PO_RECEIVED", good, "Purchase order receipt", order);
        }
        if (damaged) movement(variant, "PO_DAMAGED", damaged, "Damaged on arrival. Excluded from on-hand stock.", order);
      } else if (action === "receive" || action === "adjust" || action === "damage") {
        const reason = field(input.reason, 200, 3);
        const delta = action === "adjust" && typeof input.quantity === "number" && input.quantity < 0
          ? -quantity(-input.quantity, 1) : quantity(input.quantity, 1) * (action === "damage" ? -1 : 1);
        stock(variant, delta);
        movement(variant, action === "receive" ? "RECEIVED" : action === "damage" ? "DAMAGED" : "ADJUSTED", delta, reason);
      } else throw new InputError("Choose an inventory action.");
    }
  }).immediate();
  return inventoryOperations();
}
