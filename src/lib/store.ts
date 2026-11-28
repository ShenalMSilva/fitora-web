import { checkoutShipping, type ShippingRate } from "./checkout-shipping";
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db, catalogue, withProfileScope } from "./db";
import type { Product } from "./catalogue";
import { InputError } from "./http";
import { checkoutLines, quotePromotion, recordPromotion } from "./promotions";
import { addNotification, notifyLowStock, notifyRoles } from "./notifications";
import { writeAudit } from "./audit-log";
import { searchScore } from "./searching-algorithm";
import type { ShoppingPreferences } from "./recommendation-algorithm";
import { isValidEmail, isValidPhone, isValidOptionalPhone, passwordValidationError } from "./phone-validation";
import { womenswearProducts } from "./womenswear-catalogue";

const SESSION_COOKIE = "fitora_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const GUEST_CART_COOKIE = "fitora_guest_cart";
const GUEST_CART_SECONDS = 60 * 60 * 24 * 30;
const scrypt = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) =>
  scryptCallback(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
    (error, key) => error ? reject(error) : resolve(key)));

export type Role = "SUPER_ADMIN" | "ADMIN" | "MANAGER" | "INVENTORY" | "ORDER_PROCESSING" | "SUPPORT" | "DELIVERY" | "CUSTOMER";
export type Permission = "products.read" | "products.create" | "products.update" | "products.delete" |
  "inventory.read" | "inventory.receive" | "orders.read" | "orders.process" | "payments.verify" |
  "returns.process" | "support.manage" | "reports.read" | "staff.manage" | "tasks.manage" | "settings.manage" | "deliveries.update" | "promotions.manage" | "reviews.moderate";
export type StoreUser = { id: string; name: string; email: string; role: Role; active: number; phone?: string; deliveryRoute?: string };
export type StoreVariant = { id: string; sku: string; size: string; color: string; price: number; compareAtPrice?: number | null; available: number; active: number };
export type StoreOrderView = {
  id: string; orderNumber: string; orderStatus: string; fulfillmentStatus: string; paymentMethod: string; paymentStatus: string;
  customerName: string; phone: string; addressLine1: string; city: string; subtotal: number; discount: number;
  shipping: number; total: number; notes: string; createdAt: string;
  promotion?: { code: string; name: string; kind: string; discountAmount: number; shippingDiscount: number } | null;
  items: { id: string; productId: string; productName: string; sku: string; size: string; color: string; quantity: number; unitPrice: number; lineTotal: number }[];
  history: { kind: string; fromStatus: string; toStatus: string; note: string; createdAt: string }[];
};
export type InventoryVariant = { id: string; sku: string; size: string; color: string; price: number; onHand: number;
  reserved: number; available: number; productId: string; name: string; category: string };
export type StoreAddress = {
  id: string; userId: string; label: string; recipientName: string; phone: string;
  addressLine1: string; addressLine2: string; city: string; district: string; province: string;
  postalCode: string; country: string; isDefaultShipping: number; isDefaultBilling: number;
};

function addColumn(connection: ReturnType<typeof db>, table: string, column: string, definition: string) {
  const columns = connection.pragma(`table_info(${table})`) as { name: string }[];
  if (!columns.some(item => item.name === column)) connection.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

export const rolePermissions: Record<Role, Permission[]> = {
  SUPER_ADMIN: ["products.read", "products.create", "products.update", "products.delete", "inventory.read", "inventory.receive", "orders.read", "orders.process", "payments.verify", "returns.process", "support.manage", "reports.read", "staff.manage", "settings.manage", "deliveries.update", "promotions.manage", "reviews.moderate"],
  ADMIN: ["products.read", "products.create", "products.update", "products.delete", "inventory.read", "inventory.receive", "orders.read", "orders.process", "payments.verify", "returns.process", "support.manage", "reports.read", "staff.manage", "settings.manage", "deliveries.update", "promotions.manage", "reviews.moderate"],
  MANAGER: ["tasks.manage", "products.read", "products.update", "inventory.read", "inventory.receive", "orders.read", "orders.process", "payments.verify", "returns.process", "support.manage", "reports.read", "deliveries.update"],
  INVENTORY: ["products.read", "products.create", "inventory.read", "inventory.receive"],
  ORDER_PROCESSING: ["products.read", "inventory.read", "orders.read", "orders.process"],
  SUPPORT: ["orders.read", "returns.process", "support.manage"],
  DELIVERY: ["orders.read", "deliveries.update"],
  CUSTOMER: [],
};

let ready = false;
export function storeDb() {
  const connection = db();
  if (ready) return connection;
  connection.pragma("foreign_keys = ON");
  connection.function("store_search_score", { deterministic: true }, (query, name, details) =>
    searchScore(String(query ?? ""), String(name ?? ""), String(details ?? "")));
  connection.exec(`
    CREATE TABLE IF NOT EXISTS StoreUser (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      passwordHash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'CUSTOMER', active INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreShoppingPreference (
      userId TEXT PRIMARY KEY REFERENCES StoreUser(id) ON DELETE CASCADE,
      gender TEXT NOT NULL DEFAULT '', style TEXT NOT NULL DEFAULT '', birthday TEXT NOT NULL DEFAULT '',
      favoriteColors TEXT NOT NULL DEFAULT '[]', hobbies TEXT NOT NULL DEFAULT '[]',
      tshirtFit TEXT NOT NULL DEFAULT '', trouserFit TEXT NOT NULL DEFAULT '', completedAt TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS StoreSession (
      tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES StoreUser(id) ON DELETE CASCADE,
      expiresAt TEXT NOT NULL, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StorePasswordReset (
      tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES StoreUser(id) ON DELETE CASCADE,
      passwordHash TEXT NOT NULL, expiresAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS store_session_user ON StoreSession(userId);
    CREATE TABLE IF NOT EXISTS StoreFavorite (
      userId TEXT NOT NULL REFERENCES StoreUser(id) ON DELETE CASCADE,
      productId TEXT NOT NULL REFERENCES Product(id) ON DELETE CASCADE,
      PRIMARY KEY(userId,productId)
    );
    CREATE TABLE IF NOT EXISTS StoreDeliveryProfile (
      userId TEXT PRIMARY KEY REFERENCES StoreUser(id) ON DELETE CASCADE,
      customerName TEXT NOT NULL, phone TEXT NOT NULL, addressLine1 TEXT NOT NULL, city TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS StoreAddress (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES StoreUser(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'Home', recipientName TEXT NOT NULL, phone TEXT NOT NULL,
      addressLine1 TEXT NOT NULL, addressLine2 TEXT NOT NULL DEFAULT '', city TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT '', province TEXT NOT NULL DEFAULT '', postalCode TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT 'Sri Lanka', isDefaultShipping INTEGER NOT NULL DEFAULT 0,
      isDefaultBilling INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS store_address_user ON StoreAddress(userId,createdAt);
    CREATE TABLE IF NOT EXISTS StoreRateLimit (
      bucket TEXT PRIMARY KEY, windowStarted INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS StoreProductMeta (
      productId TEXT PRIMARY KEY REFERENCES Product(id) ON DELETE CASCADE,
      slug TEXT NOT NULL UNIQUE, brand TEXT NOT NULL DEFAULT 'FITORA', material TEXT NOT NULL DEFAULT '',
      fitType TEXT NOT NULL DEFAULT '', published INTEGER NOT NULL DEFAULT 1,
      featured INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreCategory (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, parentId TEXT REFERENCES StoreCategory(id), active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS StoreBrand (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS StoreCollection (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS StoreProductImage (
      id TEXT PRIMARY KEY, productId TEXT NOT NULL REFERENCES Product(id) ON DELETE CASCADE,
      path TEXT NOT NULL, storageName TEXT NOT NULL DEFAULT '', alt TEXT NOT NULL DEFAULT '', sortOrder INTEGER NOT NULL DEFAULT 0,
      isCover INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS store_product_image_order ON StoreProductImage(productId,sortOrder,id);
    CREATE TABLE IF NOT EXISTS StoreVariant (
      id TEXT PRIMARY KEY, productId TEXT NOT NULL REFERENCES Product(id) ON DELETE CASCADE,
      sku TEXT NOT NULL UNIQUE, size TEXT NOT NULL, color TEXT NOT NULL, price INTEGER NOT NULL CHECK(price >= 0),
      onHand INTEGER NOT NULL DEFAULT 0 CHECK(onHand >= 0), reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved >= 0 AND reserved <= onHand),
      active INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(productId,size,color)
    );
    CREATE INDEX IF NOT EXISTS store_variant_product ON StoreVariant(productId,active,size,color);
    CREATE TABLE IF NOT EXISTS StoreCart (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL UNIQUE REFERENCES StoreUser(id) ON DELETE CASCADE,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreCartItem (
      id TEXT PRIMARY KEY, cartId TEXT NOT NULL REFERENCES StoreCart(id) ON DELETE CASCADE,
      variantId TEXT NOT NULL REFERENCES StoreVariant(id), quantity INTEGER NOT NULL CHECK(quantity > 0),
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(cartId,variantId)
    );
    CREATE TABLE IF NOT EXISTS StoreGuestCart (
      id TEXT PRIMARY KEY, tokenHash TEXT NOT NULL UNIQUE,
      expiresAt TEXT NOT NULL, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreGuestCartItem (
      id TEXT PRIMARY KEY, guestCartId TEXT NOT NULL REFERENCES StoreGuestCart(id) ON DELETE CASCADE,
      variantId TEXT NOT NULL REFERENCES StoreVariant(id), quantity INTEGER NOT NULL CHECK(quantity > 0),
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(guestCartId,variantId)
    );
    CREATE TABLE IF NOT EXISTS StoreOrder (
      id TEXT PRIMARY KEY, orderNumber TEXT NOT NULL UNIQUE, userId TEXT NOT NULL REFERENCES StoreUser(id),
      orderStatus TEXT NOT NULL DEFAULT 'NEW', fulfillmentStatus TEXT NOT NULL DEFAULT 'UNFULFILLED',
      paymentMethod TEXT NOT NULL, paymentStatus TEXT NOT NULL DEFAULT 'PENDING',
      customerName TEXT NOT NULL, phone TEXT NOT NULL, addressLine1 TEXT NOT NULL, city TEXT NOT NULL,
      subtotal INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, shipping INTEGER NOT NULL,
      total INTEGER NOT NULL, notes TEXT NOT NULL DEFAULT '', createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS store_order_user ON StoreOrder(userId,createdAt DESC);
    CREATE INDEX IF NOT EXISTS store_order_status ON StoreOrder(orderStatus,fulfillmentStatus);
    CREATE TABLE IF NOT EXISTS StoreOrderDelivery (
      orderId TEXT PRIMARY KEY REFERENCES StoreOrder(id), method TEXT NOT NULL CHECK(method IN ('STANDARD','EXPRESS')),
      addressSnapshot TEXT NOT NULL, proof BLOB CHECK(proof IS NULL OR length(proof)<=2097152)
    );
    CREATE TABLE IF NOT EXISTS StoreStaffRestriction (
      userId TEXT NOT NULL REFERENCES StoreUser(id) ON DELETE CASCADE, permission TEXT NOT NULL,
      PRIMARY KEY(userId,permission)
    );
    CREATE TABLE IF NOT EXISTS StoreStaffTask (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('WORK','ISSUE')),
      assigneeId TEXT NOT NULL REFERENCES StoreUser(id), creatorId TEXT NOT NULL REFERENCES StoreUser(id),
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','BLOCKED','DONE')),
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS staff_task_assignee ON StoreStaffTask(assigneeId,status);
    CREATE TABLE IF NOT EXISTS StoreStaffActivity (
      id TEXT PRIMARY KEY, actorId TEXT NOT NULL REFERENCES StoreUser(id), subjectId TEXT NOT NULL REFERENCES StoreUser(id),
      kind TEXT NOT NULL, detail TEXT NOT NULL, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreStaffNotice (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES StoreUser(id), taskId TEXT NOT NULL REFERENCES StoreStaffTask(id),
      text TEXT NOT NULL, readAt TEXT, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreNotification (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES StoreUser(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL, href TEXT NOT NULL DEFAULT '',
      refKey TEXT, readAt TEXT, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS store_notification_user_date ON StoreNotification(userId,createdAt DESC);
    CREATE INDEX IF NOT EXISTS store_notification_unread ON StoreNotification(userId,readAt);
    CREATE TABLE IF NOT EXISTS StoreShippingRate (
      zone TEXT NOT NULL COLLATE NOCASE, method TEXT NOT NULL CHECK(method IN ('STANDARD','EXPRESS')),
      fee INTEGER NOT NULL CHECK(fee>=0), freeFrom INTEGER CHECK(freeFrom>=0),
      active INTEGER NOT NULL CHECK(active IN (0,1)), PRIMARY KEY(zone,method)
    );
    CREATE TABLE IF NOT EXISTS StoreOrderAssignment (
      orderId TEXT PRIMARY KEY REFERENCES StoreOrder(id), processorId TEXT REFERENCES StoreUser(id),
      deliveryId TEXT REFERENCES StoreUser(id)
    );
    CREATE TABLE IF NOT EXISTS StoreShipment (
      orderId TEXT PRIMARY KEY REFERENCES StoreOrder(id), courier TEXT NOT NULL, tracking TEXT NOT NULL,
      codCollectedAt TEXT, UNIQUE(courier, tracking)
    );
    CREATE TABLE IF NOT EXISTS StoreShipmentEvent (
      id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES StoreShipment(orderId), actorId TEXT NOT NULL REFERENCES StoreUser(id),
      kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS store_shipment_event_order ON StoreShipmentEvent(orderId);
    CREATE TABLE IF NOT EXISTS StoreCheckoutKey (
      userId TEXT NOT NULL REFERENCES StoreUser(id) ON DELETE CASCADE, clientKey TEXT NOT NULL,
      orderId TEXT NOT NULL UNIQUE REFERENCES StoreOrder(id), createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(userId,clientKey)
    );
    CREATE TABLE IF NOT EXISTS StoreOrderItem (
      id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES StoreOrder(id) ON DELETE CASCADE,
      productId TEXT NOT NULL REFERENCES Product(id), variantId TEXT NOT NULL REFERENCES StoreVariant(id),
      productName TEXT NOT NULL, sku TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0), unitPrice INTEGER NOT NULL CHECK(unitPrice >= 0),
      lineTotal INTEGER NOT NULL CHECK(lineTotal >= 0)
    );
    CREATE TABLE IF NOT EXISTS StorePromotion (
      id TEXT PRIMARY KEY, code TEXT UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('PERCENT','FIXED','FREE_SHIPPING')), value INTEGER NOT NULL CHECK(value>=0),
      minimumSubtotal INTEGER NOT NULL DEFAULT 0 CHECK(minimumSubtotal>=0), startsAt TEXT, expiresAt TEXT,
      totalLimit INTEGER CHECK(totalLimit IS NULL OR totalLimit>0), perCustomerLimit INTEGER CHECK(perCustomerLimit IS NULL OR perCustomerLimit>0),
      productIds TEXT NOT NULL DEFAULT '[]', categories TEXT NOT NULL DEFAULT '[]',
      automatic INTEGER NOT NULL DEFAULT 0 CHECK(automatic IN (0,1)), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK((automatic=1 AND code IS NULL) OR (automatic=0 AND code IS NOT NULL)),
      CHECK(kind!='PERCENT' OR value<=100)
    );
    CREATE TABLE IF NOT EXISTS StorePromotionRedemption (
      id TEXT PRIMARY KEY, promotionId TEXT REFERENCES StorePromotion(id), userId TEXT NOT NULL REFERENCES StoreUser(id),
      orderId TEXT NOT NULL UNIQUE REFERENCES StoreOrder(id), codeSnapshot TEXT NOT NULL DEFAULT '', nameSnapshot TEXT NOT NULL,
      kindSnapshot TEXT NOT NULL, discountAmount INTEGER NOT NULL CHECK(discountAmount>=0), createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(promotionId,userId,orderId)
    );
    CREATE INDEX IF NOT EXISTS store_promotion_redemption_user ON StorePromotionRedemption(promotionId,userId);
    CREATE INDEX IF NOT EXISTS store_promotion_redemption_history ON StorePromotionRedemption(createdAt DESC);
    CREATE TABLE IF NOT EXISTS StoreStockReservation (
      id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES StoreOrder(id),
      variantId TEXT NOT NULL REFERENCES StoreVariant(id), quantity INTEGER NOT NULL CHECK(quantity > 0),
      status TEXT NOT NULL DEFAULT 'RESERVED', createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(orderId,variantId)
    );
    CREATE TABLE IF NOT EXISTS StoreInventoryMovement (
      id TEXT PRIMARY KEY, variantId TEXT NOT NULL REFERENCES StoreVariant(id), actorId TEXT REFERENCES StoreUser(id),
      kind TEXT NOT NULL, quantity INTEGER NOT NULL, reason TEXT NOT NULL, referenceId TEXT,
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS StoreOrderHistory (
      id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES StoreOrder(id) ON DELETE CASCADE,
      actorId TEXT REFERENCES StoreUser(id), kind TEXT NOT NULL, fromStatus TEXT NOT NULL DEFAULT '',
      toStatus TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  addColumn(connection, "StorePromotionRedemption", "shippingDiscount", "INTEGER NOT NULL DEFAULT 0 CHECK(shippingDiscount>=0)");
  // Additive product-management fields for databases created before the catalogue module.
  for (const [column, definition] of [
    ["subcategory", "TEXT NOT NULL DEFAULT ''"], ["gender", "TEXT NOT NULL DEFAULT 'Unisex'"],
    ["collection", "TEXT NOT NULL DEFAULT ''"], ["longDescription", "TEXT NOT NULL DEFAULT ''"],
    ["careInstructions", "TEXT NOT NULL DEFAULT ''"], ["newArrival", "INTEGER NOT NULL DEFAULT 0"],
    ["bestSeller", "INTEGER NOT NULL DEFAULT 0"], ["archived", "INTEGER NOT NULL DEFAULT 0"],
    ["discountPrice", "INTEGER"]
  ] as const) addColumn(connection, "StoreProductMeta", column, definition);
  addColumn(connection, "StoreUser", "phone", "TEXT NOT NULL DEFAULT ''");
  addColumn(connection, "StoreUser", "deliveryRoute", "TEXT NOT NULL DEFAULT ''");
  for (const [column, definition] of [
    ["birthday", "TEXT NOT NULL DEFAULT ''"], ["favoriteColors", "TEXT NOT NULL DEFAULT '[]'"],
    ["hobbies", "TEXT NOT NULL DEFAULT '[]'"], ["tshirtFit", "TEXT NOT NULL DEFAULT ''"],
    ["trouserFit", "TEXT NOT NULL DEFAULT ''"], ["completedAt", "TEXT NOT NULL DEFAULT ''"],
  ] as const) addColumn(connection, "StoreShoppingPreference", column, definition);
  for (const [column, definition] of [["hipCm", "REAL"], ["shoulderCm", "REAL"], ["inseamCm", "REAL"]] as const) {
    addColumn(connection, "UserProfile", column, definition);
  }
  addColumn(connection, "StoreVariant", "compareAtPrice", "INTEGER");
  addColumn(connection, "StoreProductImage", "storageName", "TEXT NOT NULL DEFAULT ''");
  const profileColumns = connection.pragma("table_info(UserProfile)") as { name: string }[];
  if (!profileColumns.some(column => column.name === "ownerUserId")) {
    connection.exec("ALTER TABLE UserProfile ADD COLUMN ownerUserId TEXT REFERENCES StoreUser(id)");
  }
  connection.exec(`UPDATE UserProfile SET ownerUserId=(SELECT id FROM StoreUser WHERE role='SUPER_ADMIN' ORDER BY createdAt LIMIT 1)
    WHERE id=1 AND ownerUserId IS NULL AND EXISTS(SELECT 1 FROM StoreUser WHERE role='SUPER_ADMIN')`);
  connection.exec(`INSERT INTO UserProfile(ownerUserId)
    SELECT u.id FROM StoreUser u WHERE u.role='CUSTOMER'
    AND NOT EXISTS(SELECT 1 FROM UserProfile p WHERE p.ownerUserId=u.id)`);
  // Migrate the legacy single delivery profile once. Existing checkout data is retained,
  // while the address book becomes the source for future defaults.
  const legacyAddresses = connection.prepare(`SELECT d.userId,d.customerName,d.phone,d.addressLine1,d.city
    FROM StoreDeliveryProfile d
    WHERE NOT EXISTS (SELECT 1 FROM StoreAddress a WHERE a.userId=d.userId)`).all() as
    { userId: string; customerName: string; phone: string; addressLine1: string; city: string }[];
  const addLegacyAddress = connection.prepare(`INSERT INTO StoreAddress
    (id,userId,label,recipientName,phone,addressLine1,city,country,isDefaultShipping,isDefaultBilling)
    VALUES (?,?,?,?,?,?,?,'Sri Lanka',1,1)`);
  for (const address of legacyAddresses) {
    addLegacyAddress.run(randomUUID(), address.userId, "Home", address.customerName, address.phone,
      address.addressLine1, address.city);
  }
  const products = catalogue();
  const upsertMeta = connection.prepare(`INSERT OR IGNORE INTO StoreProductMeta(productId,slug)
    VALUES (?,?)`);
  const addCategory = connection.prepare("INSERT OR IGNORE INTO StoreCategory(id,name) VALUES (?,?)");
  const addBrand = connection.prepare("INSERT OR IGNORE INTO StoreBrand(id,name) VALUES (?,?)");
  const addVariant = connection.prepare(`INSERT OR IGNORE INTO StoreVariant
    (id,productId,sku,size,color,price,onHand,reserved,active) VALUES (?,?,?,?,?,?,0,0,1)`);
  const seedCatalog = connection.transaction(() => {
    for (const item of products) {
      upsertMeta.run(item.id, item.id);
      addCategory.run(item.category.toLowerCase().replace(/[^a-z0-9]+/g, "-"), item.category);
      addBrand.run("fitora", "FITORA");
      const color = item.description.trim() || "Default";
      for (const size of item.sizes) {
        const suffix = `${size}-${color}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
        addVariant.run(randomUUID(), item.id, `${item.id}-${suffix}`.toUpperCase(), size, color, item.price);
      }
      const image = connection.prepare("SELECT 1 FROM StoreProductImage WHERE productId=? LIMIT 1").get(item.id);
      if (!image) connection.prepare("INSERT INTO StoreProductImage(id,productId,path,alt,sortOrder,isCover) VALUES (?,?,?,?,0,1)")
        .run(randomUUID(), item.id, item.imagePath, item.name);
    }
  });
  seedCatalog();
  const setWomenswearMeta = connection.prepare(`UPDATE StoreProductMeta SET gender='Women',subcategory=?,collection='Women''s edit',
    brand='FITORA',material='',fitType=?,longDescription=?,careInstructions=? WHERE productId=?`);
  const setWomenswearImageAlt = connection.prepare(`UPDATE StoreProductImage SET alt=? WHERE productId=? AND isCover=1`);
  connection.transaction(() => {
    for (const item of womenswearProducts) {
      setWomenswearMeta.run(item.subcategory,item.fitType,item.longDescription,item.careInstructions,item.id);
      setWomenswearImageAlt.run(`${item.name} in ${item.color}`,item.id);
    }
  })();
  connection.transaction(() => {
    const inserted = connection.prepare("INSERT OR IGNORE INTO FitoraSchemaMigration(key) VALUES (?)").run("womenswear-fit-on-v1");
    if (inserted.changes) connection.prepare("UPDATE Product SET tryOn=1 WHERE id LIKE 'womens-%'").run();
  })();
  const launchKey = "womenswear-storefront-launch-v1";
  connection.transaction(() => {
    const inserted = connection.prepare("INSERT OR IGNORE INTO FitoraSchemaMigration(key) VALUES (?)").run(launchKey);
    if (inserted.changes) connection.prepare("UPDATE StoreProductMeta SET published=1,newArrival=1 WHERE productId LIKE 'womens-%'").run();
  })();
  const openingStockKey = "womenswear-opening-stock-v1";
  const openingStockActor = connection.prepare("SELECT id FROM StoreUser WHERE role IN ('SUPER_ADMIN','ADMIN') AND active=1 ORDER BY CASE role WHEN 'SUPER_ADMIN' THEN 0 ELSE 1 END LIMIT 1").get() as {id:string}|undefined;
  connection.exec(`CREATE TABLE IF NOT EXISTS StoreAuditLog(
    id TEXT PRIMARY KEY,actorId TEXT NOT NULL REFERENCES StoreUser(id),action TEXT NOT NULL,
    entityType TEXT NOT NULL,entityId TEXT NOT NULL,changes TEXT NOT NULL DEFAULT '{}',createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS store_audit_created ON StoreAuditLog(createdAt DESC);
    CREATE INDEX IF NOT EXISTS store_audit_entity ON StoreAuditLog(entityType,entityId,createdAt DESC);`);
  if (openingStockActor) connection.transaction(() => {
    const inserted = connection.prepare("INSERT OR IGNORE INTO FitoraSchemaMigration(key) VALUES (?)").run(openingStockKey);
    if (!inserted.changes) return;
    const soldOut = new Set(["womens-burgundy-long-coat-dress", "womens-olive-wrap-maxi-dress"]);
    const variants = connection.prepare(`SELECT v.id,v.sku,v.productId,v.onHand FROM StoreVariant v
      JOIN StoreProductMeta m ON m.productId=v.productId WHERE m.gender='Women' AND v.active=1`).all() as
      {id:string;sku:string;productId:string;onHand:number}[];
    const addMovement = connection.prepare(`INSERT INTO StoreInventoryMovement(id,variantId,actorId,kind,quantity,reason)
      VALUES (?,?,?,'RECEIVED',?,?)`);
    const addAudit = connection.prepare("INSERT INTO StoreAuditLog(id,actorId,action,entityType,entityId,changes) VALUES (?,?,?, ?, ?, ?)");
    const setStock = connection.prepare("UPDATE StoreVariant SET onHand=? WHERE id=? AND reserved=0");
    for (const variant of variants) {
      if (soldOut.has(variant.productId) || variant.onHand !== 0) continue;
      const movementId = randomUUID();
      const reason = "Initial women's catalogue opening stock";
      setStock.run(4, variant.id);
      addMovement.run(movementId, variant.id, openingStockActor.id, 4, reason);
      addAudit.run(randomUUID(),openingStockActor.id,"RECEIVED","INVENTORY",movementId,JSON.stringify({sku:variant.sku,quantity:4,kind:"RECEIVED"}));
    }
  })();
  connection.prepare("DELETE FROM StoreSession WHERE expiresAt <= CURRENT_TIMESTAMP").run();
  ready = true;
  return connection;
}

export type CustomerShoppingPreferences = Pick<ShoppingPreferences, "gender"|"style"> & {
  birthday: string; favoriteColors: string[]; hobbies: string[]; tshirtFit: string; trouserFit: string;
  purchases: { category: string; color: string; count: number }[];
};
export function shoppingPreferences(userId: string): CustomerShoppingPreferences | undefined {
  const row = storeDb().prepare(`SELECT gender,style,birthday,favoriteColors,hobbies,tshirtFit,trouserFit
    FROM StoreShoppingPreference WHERE userId=?`).get(userId) as
    Omit<CustomerShoppingPreferences, "heightCm"|"chestCm"|"waistCm"|"purchases"> & { favoriteColors: string; hobbies: string } | undefined;
  if (!row) return undefined;
  const purchases = storeDb().prepare(`SELECT p.category,i.color,sum(i.quantity) AS count
    FROM StoreOrder o JOIN StoreOrderItem i ON i.orderId=o.id JOIN Product p ON p.id=i.productId
    WHERE o.userId=? AND o.paymentStatus='PAID' AND o.orderStatus<>'CANCELLED'
    GROUP BY p.category,i.color ORDER BY count DESC`).all(userId) as CustomerShoppingPreferences["purchases"];
  return { ...row, favoriteColors: JSON.parse(row.favoriteColors), hobbies: JSON.parse(row.hobbies), purchases };
}
export function customerOnboardingComplete(userId: string) {
  return Boolean(storeDb().prepare("SELECT 1 FROM StoreShoppingPreference WHERE userId=? AND completedAt<>''").get(userId));
}

export function saveCustomerOnboarding(user: StoreUser, input: {
  birthday: string; gender: string; heightCm: number; chestCm: number; waistCm: number;
  hipCm: number; shoulderCm: number; inseamCm: number; favoriteColors: string[];
  hobbies: string[]; tshirtFit: string; trouserFit: string;
}) {
  if (user.role !== "CUSTOMER") throw new InputError("Customer onboarding is only available for customer accounts.", 403);
  const birthday = new Date(`${input.birthday}T12:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birthday.getFullYear();
  if (today.getMonth() < birthday.getMonth() || (today.getMonth() === birthday.getMonth() && today.getDate() < birthday.getDate())) age--;
  if (!Number.isFinite(birthday.getTime()) || age < 13 || age > 120) throw new InputError("Enter a valid birthday. You must be at least 13 years old.");
  if (input.gender !== "Men" && input.gender !== "Women") throw new InputError("Choose a collection.");
  for (const [key, min, max] of [["heightCm",80,250],["chestCm",30,250],["waistCm",30,250],["hipCm",30,300],["shoulderCm",20,100],["inseamCm",30,150]] as const) {
    const value = input[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new InputError(`Check the ${key.replace("Cm", "")} measurement.`);
  }
  const allowedColors = ["Black","White","Navy","Blue","Green","Brown","Beige","Grey","Red","Pink"];
  const allowedHobbies = ["Casual wear","Workwear","Travel","Fitness","Outdoor","Minimal style","Streetwear"];
  if (!Array.isArray(input.favoriteColors) || input.favoriteColors.some(value => !allowedColors.includes(value)) ||
      !Array.isArray(input.hobbies) || input.hobbies.some(value => !allowedHobbies.includes(value)) ||
      !["Relaxed","Regular","Oversized","Slim"].includes(input.tshirtFit) ||
      !["Relaxed","Regular","Slim","Straight"].includes(input.trouserFit)) throw new InputError("Review your style preferences.");
  const connection = storeDb();
  const save = connection.transaction(() => {
    connection.prepare(`INSERT INTO StoreShoppingPreference(userId,gender,style,birthday,favoriteColors,hobbies,tshirtFit,trouserFit,completedAt)
      VALUES (?,?, '',?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(userId) DO UPDATE SET gender=excluded.gender,style='',
      birthday=excluded.birthday,favoriteColors=excluded.favoriteColors,hobbies=excluded.hobbies,
      tshirtFit=excluded.tshirtFit,trouserFit=excluded.trouserFit,completedAt=CURRENT_TIMESTAMP`)
      .run(user.id,input.gender,input.birthday,JSON.stringify(input.favoriteColors),JSON.stringify(input.hobbies),input.tshirtFit,input.trouserFit);
    connection.prepare(`UPDATE UserProfile SET heightCm=?,chestCm=?,waistCm=?,hipCm=?,shoulderCm=?,inseamCm=?,updatedAt=CURRENT_TIMESTAMP WHERE ownerUserId=?`)
      .run(input.heightCm,input.chestCm,input.waistCm,input.hipCm,input.shoulderCm,input.inseamCm,user.id);
  });
  save();
}

export async function registerCustomer(name: string, email: string, password: string) {
  const connection = storeDb();
  if (name.trim().length < 2 || name.trim().length > 100) throw new InputError("Enter your name.");
  const normalizedEmail = email.trim().toLowerCase();
  if (!isValidEmail(normalizedEmail)) throw new InputError("Enter a valid email address.");
  const passwordError = passwordValidationError(password);
  if (passwordError) throw new InputError(passwordError);
  if (connection.prepare("SELECT 1 FROM StoreUser WHERE email=?").get(normalizedEmail)) throw new InputError("An account already uses that email.", 409);
  const id = randomUUID();
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt);
  connection.transaction(() => {
    connection.prepare("INSERT INTO StoreUser(id,name,email,passwordHash,role) VALUES (?,?,?,?, 'CUSTOMER')")
      .run(id, name.trim(), normalizedEmail, `scrypt$32768$8$1$${salt.toString("hex")}$${derived.toString("hex")}`);
    connection.prepare("INSERT INTO UserProfile(ownerUserId) VALUES (?)").run(id);
  })();
  return connection.prepare("SELECT id,name,email,role,active FROM StoreUser WHERE id=?").get(id) as StoreUser;
}

export async function authenticateCustomer(email: string, password: string) {
  if (email.length > 254 || password.length > 200) throw new InputError("Email or password is incorrect.", 401);
  const row = storeDb().prepare("SELECT * FROM StoreUser WHERE email=? COLLATE NOCASE").get(email.trim()) as
    (StoreUser & { passwordHash: string }) | undefined;
  const parts = row?.passwordHash.split("$") ?? [];
  let valid = false;
  if (row?.active && parts.length === 6 && parts[0] === "scrypt" && parts[1] === "32768" &&
      parts[2] === "8" && parts[3] === "1" && /^[\da-f]{32}$/i.test(parts[4]) && /^[\da-f]{128}$/i.test(parts[5])) {
    const expected = Buffer.from(parts[5], "hex");
    const actual = await scrypt(password, Buffer.from(parts[4], "hex"));
    valid = timingSafeEqual(actual, expected);
  } else {
    await scrypt(password, Buffer.alloc(16));
  }
  if (!valid || !row) throw new InputError("Email or password is incorrect.", 401);
  return { id: row.id, name: row.name, email: row.email, role: row.role, active: row.active } as StoreUser;
}

export function enforceLoginRateLimit(bucket: string, successful = false) {
  const connection = storeDb();
  const now = Math.floor(Date.now() / 1000);
  const row = connection.prepare("SELECT windowStarted,attempts FROM StoreRateLimit WHERE bucket=?").get(bucket) as
    { windowStarted: number; attempts: number } | undefined;
  if (successful) {
    connection.prepare("DELETE FROM StoreRateLimit WHERE bucket=?").run(bucket);
    return;
  }
  if (row && row.windowStarted + 900 > now && row.attempts >= 10) throw new InputError("Too many sign-in attempts. Wait 15 minutes and try again.", 429);
  connection.prepare(`INSERT INTO StoreRateLimit(bucket,windowStarted,attempts) VALUES (?,?,1)
    ON CONFLICT(bucket) DO UPDATE SET windowStarted=CASE WHEN StoreRateLimit.windowStarted+900<=excluded.windowStarted
      THEN excluded.windowStarted ELSE StoreRateLimit.windowStarted END,
      attempts=CASE WHEN StoreRateLimit.windowStarted+900<=excluded.windowStarted THEN 1 ELSE StoreRateLimit.attempts+1 END`)
    .run(bucket, now);
}

export function newSession(userId: string) {
  if (!storeDb().prepare("SELECT 1 FROM StoreUser WHERE id=? AND active=1").get(userId)) throw new InputError("Account unavailable.", 401);
  const token = randomBytes(32).toString("base64url");
  storeDb().prepare("INSERT INTO StoreSession(tokenHash,userId,expiresAt) VALUES (?,?,datetime('now',?))")
    .run(createHash("sha256").update(token).digest("hex"), userId, `+${SESSION_SECONDS} seconds`);
  return token;
}
export function deleteSession(token: string) {
  storeDb().prepare("DELETE FROM StoreSession WHERE tokenHash=?").run(createHash("sha256").update(token).digest("hex"));
}
export async function currentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return sessionUser(token);
}
export function sessionUser(token?: string) {
  if (!token || token.length > 100) return null;
  return storeDb().prepare(`SELECT u.id,u.name,u.email,u.role,u.active FROM StoreSession s
    JOIN StoreUser u ON u.id=s.userId WHERE s.tokenHash=? AND s.expiresAt>CURRENT_TIMESTAMP AND u.active=1`)
    .get(createHash("sha256").update(token).digest("hex")) as StoreUser | undefined ?? null;
}
export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new InputError("Sign in to continue.", 401);
  return user;
}
export async function isFittingOwner(user: StoreUser | null | undefined) {
  if (!user || (user.role !== "CUSTOMER" && user.role !== "SUPER_ADMIN")) return false;
  return Boolean(storeDb().prepare("SELECT 1 FROM UserProfile WHERE ownerUserId=?").get(user.id));
}
export function fittingProfileIdForUser(user: StoreUser) {
  const row = storeDb().prepare("SELECT id FROM UserProfile WHERE ownerUserId=?").get(user.id) as { id: number } | undefined;
  if (!row) throw new InputError("Your fitting profile is unavailable. Sign out and sign in again.", 403);
  return row.id;
}
export function withUserFittingProfile<T>(user: StoreUser, callback: () => T): T {
  return withProfileScope(fittingProfileIdForUser(user), callback);
}
export async function requireFittingOwner() {
  const user = await requireUser();
  if (!(await isFittingOwner(user))) throw new InputError("A customer account is required to use a fitting profile.", 403);
  return user;
}
export function can(user: StoreUser, permission: Permission) {
  if (!user.active || !rolePermissions[user.role]?.includes(permission)) return false;
  if (user.role === "ADMIN" || user.role === "SUPER_ADMIN") return true;
  const denied = storeDb().prepare("SELECT 1 FROM StoreStaffRestriction WHERE userId=? AND permission=?");
  const prerequisite: Partial<Record<Permission, Permission>> = {
    "inventory.receive": "inventory.read", "orders.process": "orders.read",
    "deliveries.update": "orders.read", "payments.verify": "orders.read",
  };
  const needed = prerequisite[permission];
  return !denied.get(user.id, permission) && (!needed || !denied.get(user.id, needed));
}
export function requirePermission(user: StoreUser, permission: Permission) {
  if (!can(user, permission)) throw new InputError("You do not have permission to use this feature.", 403);
}
const manageableRoles: Role[] = ["MANAGER", "INVENTORY", "ORDER_PROCESSING", "SUPPORT", "DELIVERY"];
export function assignableRoles(actor: StoreUser): Role[] {
  requirePermission(actor, "staff.manage");
  return actor.role === "SUPER_ADMIN" ? ["ADMIN", ...manageableRoles, "CUSTOMER"] : [...manageableRoles, "CUSTOMER"];
}
export async function createStaffAccount(actor: StoreUser, input: { name: string; email: string; password: string; role: string; deliveryRoute?: string }) {
  requirePermission(actor, "staff.manage");
  const name = input.name.trim(); const email = input.email.trim().toLowerCase();
  if (name.length < 2 || name.length > 100 || !isValidEmail(email)) {
    throw new InputError("Enter a staff name and valid email address.");
  }
  if (!assignableRoles(actor).includes(input.role as Role)) throw new InputError("Choose an authorized role.");
  const deliveryRoute = input.role === "DELIVERY" ? input.deliveryRoute?.trim() ?? "" : "";
  if (input.role === "DELIVERY" && (deliveryRoute.length < 2 || deliveryRoute.length > 80)) {
    throw new InputError("Enter the delivery route or area name (2–80 characters).");
  }
  const passwordError = passwordValidationError(input.password);
  if (passwordError) throw new InputError(passwordError);
  const salt = randomBytes(16); const key = await scrypt(input.password, salt); const id = randomUUID();
  try {
    const connection = storeDb();
    connection.transaction(() => {
      const current = connection.prepare("SELECT id,role,active FROM StoreUser WHERE id=?").get(actor.id) as StoreUser | undefined;
      if (!current || !assignableRoles(current).includes(input.role as Role)) throw new InputError("Choose an authorized role.", 403);
      if (deliveryRoute && connection.prepare("SELECT 1 FROM StoreUser WHERE role='DELIVERY' AND lower(trim(deliveryRoute))=lower(?)").get(deliveryRoute)) {
        throw new InputError("That delivery route name is already in use.", 409);
      }
      connection.prepare("INSERT INTO StoreUser(id,name,email,passwordHash,role,deliveryRoute) VALUES (?,?,?,?,?,?)")
        .run(id, name, email, `scrypt$32768$8$1$${salt.toString("hex")}$${key.toString("hex")}`, input.role, deliveryRoute);
      recordStaffActivity(actor.id, id, "ACCOUNT_CREATED", input.role);
      writeAudit(actor.id,"STAFF_ACCOUNT_CREATED","STAFF",id,{toRole:input.role});
    }).immediate();
  } catch (error) {
    if (String(error).includes("UNIQUE")) throw new InputError("That email already has an account.", 409);
    throw error;
  }
  return storeDb().prepare("SELECT id,name,email,role,active,deliveryRoute,createdAt FROM StoreUser WHERE id=?").get(id);
}
export function recordStaffActivity(actorId: string, subjectId: string, kind: string, detail: string) {
  storeDb().prepare("INSERT INTO StoreStaffActivity(id,actorId,subjectId,kind,detail) VALUES (?,?,?,?,?)")
    .run(randomUUID(), actorId, subjectId, kind, detail);
}
export function listStaff(actor: StoreUser) {
  requirePermission(actor, "staff.manage");
  const connection = storeDb();
  const rows = connection.prepare("SELECT id,name,email,role,active,deliveryRoute,createdAt FROM StoreUser ORDER BY createdAt DESC").all() as StoreUser[];
  return rows.map(row => ({ ...row, permissions: rolePermissions[row.role],
    restricted: (connection.prepare("SELECT permission FROM StoreStaffRestriction WHERE userId=?").all(row.id) as { permission: Permission }[])
      .map(item => item.permission) }));
}
export function updateStaffAccount(actor: StoreUser, id: string, changes: { role?: string; active?: boolean; name?: string; email?: string; deliveryRoute?: string; restricted?: string[] }) {
  requirePermission(actor, "staff.manage");
  if (id === actor.id) throw new InputError("You cannot change your own access here.", 403);
  const connection = storeDb();
  const target = connection.prepare("SELECT role,deliveryRoute FROM StoreUser WHERE id=?").get(id) as { role: string; deliveryRoute: string } | undefined;
  if (!target || target.role === "SUPER_ADMIN" || (target.role === "ADMIN" && actor.role !== "SUPER_ADMIN")) throw new InputError("This account cannot be managed by you.", 403);
  if (!Object.values(changes).some(value => value !== undefined)) throw new InputError("Choose a staff update.");
  if (changes.role !== undefined && !assignableRoles(actor).includes(changes.role as Role)) throw new InputError("Choose an authorized role.");
  const role = (changes.role ?? target.role) as Role;
  const name = changes.name?.trim();
  const email = changes.email?.trim().toLowerCase();
  const deliveryRoute = changes.deliveryRoute?.trim();
  if (name !== undefined && (name.length < 2 || name.length > 100)) throw new InputError("Enter a staff name.");
  if (email !== undefined && !isValidEmail(email)) throw new InputError("Enter a valid email.");
  if (role === "DELIVERY" && ((deliveryRoute ?? target.deliveryRoute).trim().length < 2 || (deliveryRoute ?? target.deliveryRoute).trim().length > 80)) {
    throw new InputError("Enter the delivery route or area name (2–80 characters).");
  }
  if (changes.restricted && (!manageableRoles.includes(role) || changes.restricted.some(p => !rolePermissions[role].includes(p as Permission)))) {
    throw new InputError("Restrictions must belong to the selected operational role.");
  }
  return connection.transaction(() => {
    if (email && connection.prepare("SELECT 1 FROM StoreUser WHERE email=? AND id!=?").get(email, id)) {
      throw new InputError("That email already has an account.", 409);
    }
    const routeToSave = deliveryRoute ?? target.deliveryRoute;
    if (role === "DELIVERY" && connection.prepare("SELECT 1 FROM StoreUser WHERE role='DELIVERY' AND lower(trim(deliveryRoute))=lower(?) AND id!=?").get(routeToSave, id)) {
      throw new InputError("That delivery route name is already in use.", 409);
    }
    connection.prepare(`UPDATE StoreUser SET role=?,active=COALESCE(?,active),name=COALESCE(?,name),
      email=COALESCE(?,email),deliveryRoute=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?`)
      .run(role, changes.active === undefined ? null : Number(changes.active), name ?? null, email ?? null, routeToSave, id);
    if (role !== target.role || changes.restricted) {
      connection.prepare("DELETE FROM StoreStaffRestriction WHERE userId=?").run(id);
      for (const permission of new Set(changes.restricted ?? [])) {
        connection.prepare("INSERT INTO StoreStaffRestriction VALUES (?,?)").run(id, permission);
      }
    }
    connection.prepare("DELETE FROM StoreSession WHERE userId=?").run(id);
    connection.prepare("DELETE FROM StorePasswordReset WHERE userId=?").run(id);
    if (role === "CUSTOMER" && !connection.prepare("SELECT 1 FROM UserProfile WHERE ownerUserId=?").get(id)) {
      connection.prepare("INSERT INTO UserProfile(ownerUserId) VALUES (?)").run(id);
    }
    recordStaffActivity(actor.id, id, "ACCOUNT_UPDATED", [
      changes.role !== undefined && "Role: " + role, changes.active !== undefined && (changes.active ? "Activated" : "Deactivated"),
      changes.name !== undefined && "Name edited", changes.email !== undefined && "Email edited",
      changes.deliveryRoute !== undefined && "Delivery route edited",
      changes.restricted !== undefined && "Permissions updated",
    ].filter(Boolean).join(" · "));
    writeAudit(actor.id,"STAFF_ACCOUNT_UPDATED","STAFF",id,{fromRole:target.role,toRole:role,
      active:changes.active===undefined?undefined:changes.active,permissionsChanged:changes.restricted!==undefined});
    return connection.prepare("SELECT id,name,email,role,active,deliveryRoute,createdAt FROM StoreUser WHERE id=?").get(id);
  }).immediate();
}
export function sessionCookie(token: string) {
  return { name: SESSION_COOKIE, value: token, httpOnly: true as const, secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const, path: "/", maxAge: SESSION_SECONDS };
}
export function clearSessionCookie() {
  return { name: SESSION_COOKIE, value: "", httpOnly: true as const, secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const, path: "/", maxAge: 0 };
}
export function guestCartCookie(token: string) {
  return { name: GUEST_CART_COOKIE, value: token, httpOnly: true as const, secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const, path: "/", maxAge: GUEST_CART_SECONDS };
}
export function clearGuestCartCookie() {
  return { name: GUEST_CART_COOKIE, value: "", httpOnly: true as const, secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const, path: "/", maxAge: 0 };
}
export const guestCartCookieName = GUEST_CART_COOKIE;

export type ShopQuery = {
  query?: string; category?: string; gender?: string; size?: string; color?: string;
  brand?: string; material?: string; minPrice?: number; maxPrice?: number;
  stock?: "in" | "out"; sort?: "newest" | "price-asc" | "price-desc" | "name" | "featured";
  page?: number; pageSize?: number;
};
export type ShopProduct = Product & {
  brand: string; material: string; fitType: string; subcategory: string; gender: string; collection: string;
  longDescription: string; careInstructions: string; featured: boolean; newArrival: boolean; bestSeller: boolean;
  discountPrice: number | null; updatedAt: string; gallery: { id: string; path: string; alt: string; sortOrder: number; isCover: number }[];
  variants: StoreVariant[]; available: number;
};
export type ShopPage = { products: ShopProduct[]; total: number; page: number; pageSize: number };

function shopProductRows(includeUnpublished = false) {
  const connection = storeDb();
  return catalogue().flatMap(item => {
    const metadata = connection.prepare(`SELECT published,brand,material,fitType,subcategory,gender,collection,longDescription,updatedAt,
      careInstructions,featured,newArrival,bestSeller,archived,discountPrice FROM StoreProductMeta WHERE productId=?`).get(item.id) as
      { published: number; brand: string; material: string; fitType: string; subcategory: string; gender: string; collection: string;
        longDescription: string; updatedAt: string; careInstructions: string; featured: number; newArrival: number; bestSeller: number;
        archived: number; discountPrice: number | null } | undefined;
    if (!metadata || metadata.archived || (!includeUnpublished && metadata.published === 0)) return [];
    const variants = connection.prepare(`SELECT id,sku,size,color,price,compareAtPrice,(onHand-reserved) AS available,active
      FROM StoreVariant WHERE productId=? AND active=1 ORDER BY rowid`).all(item.id) as StoreVariant[];
    const gallery = connection.prepare("SELECT id,path,alt,sortOrder,isCover FROM StoreProductImage WHERE productId=? ORDER BY sortOrder,id")
      .all(item.id) as ShopProduct["gallery"];
    const price = variants.length ? Math.min(...variants.map(v => v.price)) : item.price;
    return [{ ...item, price, brand: metadata.brand, material: metadata.material, fitType: metadata.fitType,
      subcategory: metadata.subcategory, gender: metadata.gender, collection: metadata.collection,
      longDescription: metadata.longDescription, updatedAt: metadata.updatedAt, careInstructions: metadata.careInstructions,
      featured: Boolean(metadata.featured), newArrival: Boolean(metadata.newArrival), bestSeller: Boolean(metadata.bestSeller),
      discountPrice: metadata.discountPrice, gallery, variants,
      available: variants.reduce((sum, v) => sum + Math.max(v.available, 0), 0) } as ShopProduct];
  });
}

export function productsForShop() { return shopProductRows(); }

export function searchProducts(options: ShopQuery = {}): ShopPage {
  const pageSize = Math.min(48, Math.max(1, Math.floor(options.pageSize ?? 12)));
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const query = options.query?.trim().toLowerCase() ?? "";
  const scores = new Map<string, number>();
  const rows = shopProductRows().filter(item => {
    const variants = item.variants;
    const text = `${item.name} ${item.description} ${item.longDescription} ${item.category} ${item.subcategory} ${item.brand} ${item.collection} ${variants.map(v => v.sku).join(" ")}`.toLowerCase();
    const prices = variants.length ? variants.map(v => options.minPrice || options.maxPrice ? v.price : (item.discountPrice ?? v.price)) : [item.discountPrice ?? item.price];
    const score = searchScore(query, item.name, text + " " + item.id + " " + variants.map(v => v.color + " " + v.size).join(" "));
    scores.set(item.id, score);
    return score >= 0 && (!options.category || options.category === "All" || item.category === options.category || item.subcategory === options.category) &&
      (!options.gender || options.gender === "All" ||
        item.gender.toLowerCase() === options.gender.toLowerCase() ||
        options.gender === "Men" && item.gender.toLowerCase() === "unisex") &&
      (!options.size || variants.some(v => v.size.toLowerCase() === options.size!.toLowerCase())) &&
      (!options.color || variants.some(v => v.color.toLowerCase() === options.color!.toLowerCase())) &&
      (!options.brand || item.brand.toLowerCase() === options.brand.toLowerCase()) &&
      (!options.material || item.material.toLowerCase().includes(options.material.toLowerCase())) &&
      prices.some(price => (!options.minPrice || price >= options.minPrice) && (!options.maxPrice || price <= options.maxPrice)) &&
      (!options.stock || (options.stock === "in" ? item.available > 0 : item.available < 1));
  });
  switch (options.sort) {
    case "price-asc": rows.sort((a, b) => (a.discountPrice ?? a.price) - (b.discountPrice ?? b.price)); break;
    case "price-desc": rows.sort((a, b) => (b.discountPrice ?? b.price) - (a.discountPrice ?? a.price)); break;
    case "name": rows.sort((a, b) => a.name.localeCompare(b.name)); break;
    case "featured": rows.sort((a, b) => Number(b.featured) - Number(a.featured) || Number(b.bestSeller) - Number(a.bestSeller)); break;
    default: rows.sort((a, b) => (options.sort === "newest" ? 0 : scores.get(b.id)! - scores.get(a.id)!) || b.id.localeCompare(a.id));
  }
  const total = rows.length;
  return { products: rows.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
}

export function catalogueOptions() {
  const connection = storeDb();
  const values = (table: string) => connection.prepare(`SELECT name FROM ${table} WHERE active=1 ORDER BY name`).all() as { name: string }[];
  const categories = connection.prepare("SELECT DISTINCT category AS name FROM Product ORDER BY category").all() as { name: string }[];
  const subcategories = connection.prepare("SELECT DISTINCT subcategory AS name FROM StoreProductMeta WHERE subcategory<>'' ORDER BY subcategory").all() as { name: string }[];
  const sizes = connection.prepare("SELECT DISTINCT size AS name FROM StoreVariant WHERE active=1 ORDER BY size").all() as { name: string }[];
  const colors = connection.prepare("SELECT DISTINCT color AS name FROM StoreVariant WHERE active=1 ORDER BY color").all() as { name: string }[];
  const materials = connection.prepare("SELECT DISTINCT material AS name FROM StoreProductMeta WHERE material<>'' ORDER BY material").all() as { name: string }[];
  return { categories: categories.map(x => x.name), subcategories: subcategories.map(x => x.name), brands: values("StoreBrand").map(x => x.name), collections: values("StoreCollection").map(x => x.name), sizes: sizes.map(x => x.name), colors: colors.map(x => x.name), materials: materials.map(x => x.name) };
}

export function favoritesFor(userId: string) {
  const connection = storeDb();
  const rows = connection.prepare("SELECT productId FROM StoreFavorite WHERE userId=?").all(userId) as { productId: string }[];
  const ids = new Set(rows.map(row => row.productId));
  return productsForShop().filter(item => ids.has(item.id)).map(({ id, name, price, imagePath, available }) => ({
    id, name, price, imagePath, available,
    defaultVariantId: (connection.prepare(`SELECT id FROM StoreVariant WHERE productId=? AND active=1 AND onHand-reserved>0 ORDER BY size LIMIT 1`)
      .get(id) as { id: string } | undefined)?.id ?? null,
  }));
}

export type DeliveryProfile = { customerName: string; phone: string; addressLine1: string; city: string };
export function deliveryProfile(userId: string) {
  const address = storeDb().prepare(`SELECT recipientName AS customerName,phone,addressLine1,city
    FROM StoreAddress WHERE userId=? AND isDefaultShipping=1 ORDER BY updatedAt DESC LIMIT 1`).get(userId) as DeliveryProfile | undefined;
  if (address) return address;
  return storeDb().prepare("SELECT customerName,phone,addressLine1,city FROM StoreDeliveryProfile WHERE userId=?")
    .get(userId) as DeliveryProfile | undefined;
}

export function accountDetails(userId: string) {
  const connection = storeDb();
  const user = connection.prepare("SELECT id,name,email,phone,role,active FROM StoreUser WHERE id=?").get(userId) as
    (StoreUser & { phone: string }) | undefined;
  if (!user) throw new InputError("Account not found.", 404);
  return { id: user.id, name: user.name, email: user.email, phone: user.phone ?? "", role: user.role, active: user.active };
}

export function saveDeliveryProfile(userId: string, input: { customerName: string; phone: string; addressLine1: string; city: string }) {
  const customerName = input.customerName.trim();
  const phone = input.phone.trim();
  const addressLine1 = input.addressLine1.trim();
  const city = input.city.trim();
  if (customerName.length < 2 || customerName.length > 100 || !isValidPhone(phone) ||
      addressLine1.length < 5 || addressLine1.length > 300 || city.length < 2 || city.length > 100) {
    throw new InputError("Enter a name, phone number, delivery address and city.");
  }
  const connection = storeDb();
  connection.transaction(() => {
    connection.prepare(`INSERT INTO StoreDeliveryProfile(userId,customerName,phone,addressLine1,city) VALUES (?,?,?,?,?)
      ON CONFLICT(userId) DO UPDATE SET customerName=excluded.customerName,phone=excluded.phone,
      addressLine1=excluded.addressLine1,city=excluded.city`).run(userId, customerName, phone, addressLine1, city);
    const existing = connection.prepare("SELECT id FROM StoreAddress WHERE userId=? AND isDefaultShipping=1 ORDER BY updatedAt DESC LIMIT 1").get(userId) as { id: string } | undefined;
    if (existing) {
      connection.prepare(`UPDATE StoreAddress SET recipientName=?,phone=?,addressLine1=?,city=?,updatedAt=CURRENT_TIMESTAMP WHERE id=? AND userId=?`)
        .run(customerName, phone, addressLine1, city, existing.id, userId);
    } else {
      connection.prepare(`INSERT INTO StoreAddress
        (id,userId,label,recipientName,phone,addressLine1,city,country,isDefaultShipping,isDefaultBilling)
        VALUES (?,?,?,?,?,?,?,'Sri Lanka',1,1)`).run(randomUUID(), userId, "Home", customerName, phone, addressLine1, city);
    }
    connection.prepare("UPDATE StoreUser SET phone=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(phone, userId);
  })();
  return deliveryProfile(userId) ?? null;
}

export function listAddresses(userId: string) {
  return storeDb().prepare(`SELECT id,userId,label,recipientName,phone,addressLine1,addressLine2,city,district,province,
    postalCode,country,isDefaultShipping,isDefaultBilling FROM StoreAddress WHERE userId=? ORDER BY isDefaultShipping DESC,isDefaultBilling DESC,updatedAt DESC`)
    .all(userId) as StoreAddress[];
}

function addressText(value: unknown, label: string, min: number, max: number, required = true) {
  if (value === undefined && !required) return "";
  if (typeof value !== "string") throw new InputError(`Enter a valid ${label}.`);
  const trimmed = value.trim();
  if ((required && trimmed.length < min) || trimmed.length > max) throw new InputError(`Enter a valid ${label}.`);
  return trimmed;
}

type AddressInput = Partial<Omit<StoreAddress, "id" | "userId" | "isDefaultShipping" | "isDefaultBilling">> & {
  isDefaultShipping?: boolean; isDefaultBilling?: boolean;
};
function normalizedAddress(input: AddressInput, fallback?: StoreAddress) {
  const phone = addressText(input.phone ?? fallback?.phone, "phone number", 10, 10);
  if (!isValidPhone(phone)) throw new InputError("Phone number must contain exactly 10 digits.");
  return {
    label: addressText(input.label ?? fallback?.label ?? "Home", "address label", 1, 50),
    recipientName: addressText(input.recipientName ?? fallback?.recipientName, "recipient name", 2, 100),
    phone,
    addressLine1: addressText(input.addressLine1 ?? fallback?.addressLine1, "address", 5, 200),
    addressLine2: addressText(input.addressLine2 ?? fallback?.addressLine2 ?? "", "address line 2", 0, 200, false),
    city: addressText(input.city ?? fallback?.city, "city", 2, 100),
    district: addressText(input.district ?? fallback?.district ?? "", "district", 0, 100, false),
    province: addressText(input.province ?? fallback?.province ?? "", "province", 0, 100, false),
    postalCode: addressText(input.postalCode ?? fallback?.postalCode ?? "", "postal code", 0, 20, false),
    country: addressText(input.country ?? fallback?.country ?? "Sri Lanka", "country", 2, 80),
    isDefaultShipping: input.isDefaultShipping === true,
    isDefaultBilling: input.isDefaultBilling === true,
  };
}

export function createAddress(userId: string, input: AddressInput) {
  const connection = storeDb();
  const current = listAddresses(userId);
  const value = normalizedAddress(input);
  const shipping = value.isDefaultShipping || current.length === 0;
  const billing = value.isDefaultBilling || current.length === 0;
  const id = randomUUID();
  connection.transaction(() => {
    if (shipping) connection.prepare("UPDATE StoreAddress SET isDefaultShipping=0 WHERE userId=?").run(userId);
    if (billing) connection.prepare("UPDATE StoreAddress SET isDefaultBilling=0 WHERE userId=?").run(userId);
    connection.prepare(`INSERT INTO StoreAddress(id,userId,label,recipientName,phone,addressLine1,addressLine2,city,district,province,postalCode,country,isDefaultShipping,isDefaultBilling)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, userId, value.label, value.recipientName, value.phone, value.addressLine1,
      value.addressLine2, value.city, value.district, value.province, value.postalCode, value.country, shipping ? 1 : 0, billing ? 1 : 0);
  })();
  return listAddresses(userId).find(address => address.id === id)!;
}

export function updateAddress(userId: string, id: string, input: AddressInput) {
  const connection = storeDb();
  const current = connection.prepare("SELECT * FROM StoreAddress WHERE id=? AND userId=?").get(id, userId) as StoreAddress | undefined;
  if (!current) throw new InputError("Address not found.", 404);
  const value = normalizedAddress(input, current);
  connection.transaction(() => {
    if (value.isDefaultShipping) connection.prepare("UPDATE StoreAddress SET isDefaultShipping=0 WHERE userId=?").run(userId);
    if (value.isDefaultBilling) connection.prepare("UPDATE StoreAddress SET isDefaultBilling=0 WHERE userId=?").run(userId);
    connection.prepare(`UPDATE StoreAddress SET label=?,recipientName=?,phone=?,addressLine1=?,addressLine2=?,city=?,district=?,province=?,postalCode=?,country=?,
      isDefaultShipping=CASE WHEN ? THEN 1 ELSE isDefaultShipping END,isDefaultBilling=CASE WHEN ? THEN 1 ELSE isDefaultBilling END,updatedAt=CURRENT_TIMESTAMP
      WHERE id=? AND userId=?`).run(value.label, value.recipientName, value.phone, value.addressLine1, value.addressLine2, value.city,
      value.district, value.province, value.postalCode, value.country, value.isDefaultShipping ? 1 : 0, value.isDefaultBilling ? 1 : 0, id, userId);
    const updated = connection.prepare("SELECT isDefaultShipping,isDefaultBilling FROM StoreAddress WHERE id=? AND userId=?").get(id, userId) as { isDefaultShipping: number; isDefaultBilling: number };
    if (!updated.isDefaultShipping && !updated.isDefaultBilling && listAddresses(userId).length === 1) {
      connection.prepare("UPDATE StoreAddress SET isDefaultShipping=1,isDefaultBilling=1 WHERE id=? AND userId=?").run(id, userId);
    }
  })();
  return listAddresses(userId).find(address => address.id === id)!;
}

export function deleteAddress(userId: string, id: string) {
  const connection = storeDb();
  const current = connection.prepare("SELECT isDefaultShipping,isDefaultBilling FROM StoreAddress WHERE id=? AND userId=?").get(id, userId) as
    { isDefaultShipping: number; isDefaultBilling: number } | undefined;
  if (!current) throw new InputError("Address not found.", 404);
  const remove = connection.transaction(() => {
    connection.prepare("DELETE FROM StoreAddress WHERE id=? AND userId=?").run(id, userId);
    if (current.isDefaultShipping) connection.prepare(`UPDATE StoreAddress SET isDefaultShipping=1 WHERE id=(SELECT id FROM StoreAddress WHERE userId=? ORDER BY updatedAt DESC LIMIT 1)`).run(userId);
    if (current.isDefaultBilling) connection.prepare(`UPDATE StoreAddress SET isDefaultBilling=1 WHERE id=(SELECT id FROM StoreAddress WHERE userId=? ORDER BY updatedAt DESC LIMIT 1)`).run(userId);
  });
  remove.immediate();
  return listAddresses(userId);
}

export async function updateAccountDetails(user: StoreUser, input: { name: string; email: string; phone?: string; currentPassword?: string }) {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const phone = (input.phone ?? "").trim();
  if (name.length < 2 || name.length > 100) throw new InputError("Enter your name.");
  if (!isValidEmail(email)) throw new InputError("Enter a valid email address.");
  if (!isValidOptionalPhone(phone)) throw new InputError("Phone number must contain exactly 10 digits.");
  const connection = storeDb();
  const emailChanged = email !== user.email.toLowerCase();
  if (emailChanged) {
    if (typeof input.currentPassword !== "string" || !input.currentPassword) throw new InputError("Confirm your current password before changing your email.");
    await authenticateCustomer(user.email, input.currentPassword);
    if (connection.prepare("SELECT 1 FROM StoreUser WHERE email=? COLLATE NOCASE AND id<>?").get(email, user.id)) throw new InputError("That email is already in use.", 409);
  }
  connection.prepare("UPDATE StoreUser SET name=?,email=?,phone=?,updatedAt=CURRENT_TIMESTAMP WHERE id=? AND active=1")
    .run(name, email, phone, user.id);
  return accountDetails(user.id);
}

export async function deactivateAccount(user: StoreUser, password: string) {
  if (typeof password !== "string" || !password) throw new InputError("Enter your current password.");
  await authenticateCustomer(user.email, password);
  const connection = storeDb();
  connection.transaction(() => {
    connection.prepare("UPDATE StoreUser SET active=0,updatedAt=CURRENT_TIMESTAMP WHERE id=? AND active=1").run(user.id);
    connection.prepare("DELETE FROM StoreSession WHERE userId=?").run(user.id);
    connection.prepare("DELETE FROM StorePasswordReset WHERE userId=?").run(user.id);
  })();
}

export function wishlistMoveToCart(userId: string, productId: string, variantId?: string) {
  const connection = storeDb();
  if (!connection.prepare("SELECT 1 FROM StoreFavorite WHERE userId=? AND productId=?").get(userId, productId)) throw new InputError("Save this product to your wishlist first.", 404);
  const selected = variantId
    ? connection.prepare(`SELECT v.id FROM StoreVariant v JOIN StoreProductMeta m ON m.productId=v.productId
      WHERE v.id=? AND v.productId=? AND v.active=1 AND m.published=1 AND v.onHand-v.reserved>0`).get(variantId, productId) as { id: string } | undefined
    : connection.prepare(`SELECT v.id FROM StoreVariant v JOIN StoreProductMeta m ON m.productId=v.productId
      WHERE v.productId=? AND v.active=1 AND m.published=1 AND v.onHand-v.reserved>0 ORDER BY v.size LIMIT 1`).get(productId) as { id: string } | undefined;
  if (!selected) throw new InputError("This wishlist item is currently out of stock.", 409);
  return addCartItem(userId, selected.id, 1);
}

export function tryOnHistory(userId: string) {
  const profile = fittingProfileIdForUser(storeUserById(userId));
  return db().prepare(`SELECT r.id,r.productId,p.name AS productName,r.status,r.errorMessage,r.finalImagePath,r.createdAt
    FROM TryOnResult r JOIN Product p ON p.id=r.productId WHERE r.profileId=? AND r.status!='invalidated' ORDER BY r.createdAt DESC LIMIT 50`)
    .all(profile).map(row => {
      const item = row as { id: string; productId: string; productName: string; status: string; errorMessage: string | null; finalImagePath: string | null; createdAt: string };
      return { id: item.id, productId: item.productId, productName: item.productName, status: item.status,
        errorMessage: item.errorMessage, image: item.finalImagePath ? `/api/try-on/${item.id}?image=1` : null, createdAt: item.createdAt };
    });
}

function storeUserById(userId: string) {
  const user = storeDb().prepare("SELECT id,name,email,role,active FROM StoreUser WHERE id=? AND active=1").get(userId) as StoreUser | undefined;
  if (!user) throw new InputError("Account unavailable.", 401);
  return user;
}

export function saveFavorite(userId: string, productId: string, saved: boolean) {
  const connection = storeDb();
  if (saved) {
    if (!connection.prepare("SELECT 1 FROM StoreProductMeta WHERE productId=? AND published=1").get(productId)) {
      throw new InputError("Product not found.", 404);
    }
    connection.prepare("INSERT OR IGNORE INTO StoreFavorite(userId,productId) VALUES (?,?)").run(userId, productId);
  } else {
    connection.prepare("DELETE FROM StoreFavorite WHERE userId=? AND productId=?").run(userId, productId);
  }
  return favoritesFor(userId);
}

export async function changePassword(user: StoreUser, current: string, next: string) {
  if (current.length > 200) throw new InputError("The current password is too long.");
  const passwordError = passwordValidationError(next);
  if (passwordError) throw new InputError(passwordError);
  const connection = storeDb();
  const previous = connection.prepare("SELECT passwordHash FROM StoreUser WHERE id=?").get(user.id) as { passwordHash: string };
  await authenticateCustomer(user.email, current);
  const salt = randomBytes(16);
  const key = await scrypt(next, salt);
  return connection.transaction(() => {
    const changed = connection.prepare("UPDATE StoreUser SET passwordHash=?,updatedAt=CURRENT_TIMESTAMP WHERE id=? AND active=1 AND passwordHash=?")
      .run(`scrypt$32768$8$1$${salt.toString("hex")}$${key.toString("hex")}`, user.id, previous.passwordHash);
    if (!changed.changes) throw new InputError("Your account changed. Try again.", 409);
    connection.prepare("DELETE FROM StoreSession WHERE userId=?").run(user.id);
    return newSession(user.id);
  }).immediate();
}

function cartIdFor(userId: string) {
  const connection = storeDb();
  connection.prepare("INSERT OR IGNORE INTO StoreCart(id,userId) VALUES (?,?)").run(randomUUID(), userId);
  return (connection.prepare("SELECT id FROM StoreCart WHERE userId=?").get(userId) as { id: string }).id;
}
type CartOption = { id: string; sku: string; size: string; color: string; price: number; available: number };
type CartItem = { cartItemId: string; quantity: number; variantId: string; sku: string; size: string; color: string;
  price: number; available: number; productId: string; name: string; imagePath: string; variants: CartOption[] };
type CartView = { items: CartItem[]; itemCount: number; subtotal: number; discount: number; shipping: number; total: number };
function cartView(cartId: string, guest = false): CartView {
  const connection = storeDb();
  const rows = (guest
    ? connection.prepare(`SELECT ci.id AS cartItemId,ci.quantity,v.id AS variantId,v.sku,v.size,v.color,
        v.price,(v.onHand-v.reserved) AS available,p.id AS productId,p.name,p.imagePath
      FROM StoreGuestCartItem ci JOIN StoreVariant v ON v.id=ci.variantId
      JOIN Product p ON p.id=v.productId JOIN StoreProductMeta m ON m.productId=p.id
      WHERE ci.guestCartId=? AND v.active=1 AND m.published=1 ORDER BY ci.createdAt`).all(cartId)
    : connection.prepare(`SELECT ci.id AS cartItemId,ci.quantity,v.id AS variantId,v.sku,v.size,v.color,
        v.price,(v.onHand-v.reserved) AS available,p.id AS productId,p.name,p.imagePath
      FROM StoreCartItem ci JOIN StoreVariant v ON v.id=ci.variantId
      JOIN Product p ON p.id=v.productId JOIN StoreProductMeta m ON m.productId=p.id
      WHERE ci.cartId=? AND v.active=1 AND m.published=1 ORDER BY ci.createdAt`).all(cartId)) as
      Omit<CartItem, "variants">[];
  const productIds = [...new Set((rows as { productId: string }[]).map(item => item.productId))];
  const optionsByProduct = new Map<string, CartOption[]>();
  const variants = connection.prepare(`SELECT v.id,v.sku,v.size,v.color,v.price,(v.onHand-v.reserved) AS available
    FROM StoreVariant v JOIN StoreProductMeta m ON m.productId=v.productId
    WHERE v.productId=? AND v.active=1 AND m.published=1 ORDER BY v.size,v.color`);
  for (const productId of productIds) optionsByProduct.set(productId, variants.all(productId) as CartOption[]);
  const visibleItems = rows.map(item => ({ ...item, variants: optionsByProduct.get(item.productId) ?? [] }));
  const subtotal = visibleItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = 0;
  const shipping = visibleItems.length ? checkoutShipping(subtotal, "STANDARD") : 0;
  return { items: visibleItems, itemCount: visibleItems.reduce((sum, item) => sum + item.quantity, 0), subtotal, discount, shipping, total: subtotal - discount + shipping };
}
export function getCart(userId: string) { return cartView(cartIdFor(userId)); }
function guestCartId(token: string) {
  if (!/^[a-zA-Z0-9_-]{40,50}$/.test(token)) return undefined;
  return (storeDb().prepare("SELECT id FROM StoreGuestCart WHERE tokenHash=? AND expiresAt>CURRENT_TIMESTAMP")
    .get(createHash("sha256").update(token).digest("hex")) as { id: string } | undefined)?.id;
}
export function createGuestCart() {
  const token = randomBytes(32).toString("base64url");
  storeDb().prepare("INSERT INTO StoreGuestCart(id,tokenHash,expiresAt) VALUES (?,?,datetime('now',?))")
    .run(randomUUID(), createHash("sha256").update(token).digest("hex"), `+${GUEST_CART_SECONDS} seconds`);
  return token;
}
export function hasGuestCart(token: string) { return Boolean(guestCartId(token)); }
export function getGuestCart(token: string) {
  const id = guestCartId(token);
  return id ? { ...cartView(id, true), guest: true as const } : null;
}
export function guestCartItemCount(token: string) {
  const id = guestCartId(token);
  if (!id) return 0;
  return (storeDb().prepare(`SELECT COALESCE(SUM(ci.quantity),0) AS count FROM StoreGuestCartItem ci
    JOIN StoreVariant v ON v.id=ci.variantId JOIN StoreProductMeta m ON m.productId=v.productId
    WHERE ci.guestCartId=? AND v.active=1 AND m.published=1`)
    .get(id) as { count: number }).count;
}
export function userCartItemCount(userId: string) {
  return (storeDb().prepare(`SELECT COALESCE(SUM(ci.quantity),0) AS count FROM StoreCart c
    JOIN StoreCartItem ci ON ci.cartId=c.id JOIN StoreVariant v ON v.id=ci.variantId
    JOIN StoreProductMeta m ON m.productId=v.productId WHERE c.userId=? AND v.active=1 AND m.published=1`)
    .get(userId) as { count: number }).count;
}
function requireQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new InputError("Choose a quantity from 1 to 20.");
}
function addCartItemToCart(cartId: string, variantId: string, quantity: number, guest = false) {
  requireQuantity(quantity);
  const connection = storeDb();
  const table = guest ? "StoreGuestCartItem" : "StoreCartItem";
  const parent = guest ? "guestCartId" : "cartId";
  const add = connection.transaction(() => {
    const variant = connection.prepare(`SELECT v.id,(v.onHand-v.reserved) AS available FROM StoreVariant v
      JOIN StoreProductMeta m ON m.productId=v.productId WHERE v.id=? AND v.active=1 AND m.published=1`).get(variantId) as
      { id: string; available: number } | undefined;
    if (!variant) throw new InputError("Choose an available product option.", 404);
    const existing = connection.prepare(`SELECT quantity FROM ${table} WHERE ${parent}=? AND variantId=?`).get(cartId, variantId) as { quantity: number } | undefined;
    if ((existing?.quantity ?? 0) + quantity > variant.available) throw new InputError("There is not enough available stock for that quantity.", 409);
    if (existing) connection.prepare(`UPDATE ${table} SET quantity=quantity+? WHERE ${parent}=? AND variantId=?`).run(quantity, cartId, variantId);
    else connection.prepare(`INSERT INTO ${table}(id,${parent},variantId,quantity) VALUES (?,?,?,?)`).run(randomUUID(), cartId, variantId, quantity);
    if (guest) connection.prepare("UPDATE StoreGuestCart SET updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(cartId);
    else connection.prepare("UPDATE StoreCart SET updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(cartId);
  });
  add.immediate();
}
export function addCartItem(userId: string, variantId: string, quantity: number) {
  const cartId = cartIdFor(userId);
  addCartItemToCart(cartId, variantId, quantity);
  return getCart(userId);
}
export function addGuestCartItem(token: string, variantId: string, quantity: number) {
  const cartId = guestCartId(token);
  if (!cartId) throw new InputError("Your guest cart expired. Refresh and try again.", 401);
  addCartItemToCart(cartId, variantId, quantity, true);
  return getGuestCart(token);
}
function setCartQuantityForCart(cartId: string, itemId: string, quantity: number, guest = false) {
  const connection = storeDb();
  const table = guest ? "StoreGuestCartItem" : "StoreCartItem";
  const parent = guest ? "guestCartId" : "cartId";
  if (quantity === 0) {
    connection.prepare(`DELETE FROM ${table} WHERE id=? AND ${parent}=?`).run(itemId, cartId);
    return;
  }
  requireQuantity(quantity);
  const update = connection.transaction(() => {
    const item = connection.prepare(`SELECT ci.variantId,(v.onHand-v.reserved) AS available FROM ${table} ci
      JOIN StoreVariant v ON v.id=ci.variantId WHERE ci.id=? AND ci.${parent}=?`).get(itemId, cartId) as
      { variantId: string; available: number } | undefined;
    if (!item) throw new InputError("Cart item not found.", 404);
    if (quantity > item.available) throw new InputError("There is not enough available stock for that quantity.", 409);
    connection.prepare(`UPDATE ${table} SET quantity=? WHERE id=? AND ${parent}=?`).run(quantity, itemId, cartId);
  });
  update.immediate();
}
export function setCartQuantity(userId: string, itemId: string, quantity: number) {
  setCartQuantityForCart(cartIdFor(userId), itemId, quantity);
  return getCart(userId);
}
export function setGuestCartQuantity(token: string, itemId: string, quantity: number) {
  const cartId = guestCartId(token);
  if (!cartId) throw new InputError("Your guest cart expired. Refresh and try again.", 401);
  setCartQuantityForCart(cartId, itemId, quantity, true);
  return getGuestCart(token);
}
function changeCartVariantForCart(cartId: string, itemId: string, variantId: string, guest = false) {
  if (!variantId || variantId.length > 200) throw new InputError("Choose a product option.");
  const connection = storeDb();
  const table = guest ? "StoreGuestCartItem" : "StoreCartItem";
  const parent = guest ? "guestCartId" : "cartId";
  const update = connection.transaction(() => {
    const item = connection.prepare(`SELECT ci.variantId,ci.quantity,v.productId FROM ${table} ci
      JOIN StoreVariant v ON v.id=ci.variantId WHERE ci.id=? AND ci.${parent}=?`).get(itemId, cartId) as
      { variantId: string; quantity: number; productId: string } | undefined;
    if (!item) throw new InputError("Cart item not found.", 404);
    const target = connection.prepare(`SELECT v.productId,(v.onHand-v.reserved) AS available FROM StoreVariant v
      JOIN StoreProductMeta m ON m.productId=v.productId WHERE v.id=? AND v.active=1 AND m.published=1`).get(variantId) as
      { productId: string; available: number } | undefined;
    if (!target || target.productId !== item.productId) throw new InputError("Choose a size and colour from this product.", 404);
    if (item.variantId === variantId) return;
    const existing = connection.prepare(`SELECT id,quantity FROM ${table} WHERE ${parent}=? AND variantId=?`)
      .get(cartId, variantId) as { id: string; quantity: number } | undefined;
    const combined = item.quantity + (existing?.quantity ?? 0);
    if (combined > Math.min(20, target.available)) throw new InputError("There is not enough stock for that option and quantity.", 409);
    if (existing) {
      connection.prepare(`UPDATE ${table} SET quantity=? WHERE id=? AND ${parent}=?`).run(combined, existing.id, cartId);
      connection.prepare(`DELETE FROM ${table} WHERE id=? AND ${parent}=?`).run(itemId, cartId);
    } else connection.prepare(`UPDATE ${table} SET variantId=? WHERE id=? AND ${parent}=?`).run(variantId, itemId, cartId);
    if (guest) connection.prepare("UPDATE StoreGuestCart SET updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(cartId);
    else connection.prepare("UPDATE StoreCart SET updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(cartId);
  });
  update.immediate();
}
export function changeCartVariant(userId: string, itemId: string, variantId: string) {
  changeCartVariantForCart(cartIdFor(userId), itemId, variantId);
  return getCart(userId);
}
export function changeGuestCartVariant(token: string, itemId: string, variantId: string) {
  const cartId = guestCartId(token);
  if (!cartId) throw new InputError("Your guest cart expired. Refresh and try again.", 401);
  changeCartVariantForCart(cartId, itemId, variantId, true);
  return getGuestCart(token);
}
export function mergeGuestCartIntoUser(userId: string, token: string) {
  const guestId = guestCartId(token);
  if (!guestId) return { remainingCount: 0 };
  const cartId = cartIdFor(userId);
  const connection = storeDb();
  const merge = connection.transaction(() => {
    const rows = connection.prepare("SELECT id,variantId,quantity FROM StoreGuestCartItem WHERE guestCartId=? ORDER BY createdAt")
      .all(guestId) as { id: string; variantId: string; quantity: number }[];
    for (const row of rows) {
      const variant = connection.prepare(`SELECT v.productId,(v.onHand-v.reserved) AS available FROM StoreVariant v
        JOIN StoreProductMeta m ON m.productId=v.productId WHERE v.id=? AND v.active=1 AND m.published=1`).get(row.variantId) as
        { productId: string; available: number } | undefined;
      if (!variant) continue;
      const existing = connection.prepare("SELECT id,quantity FROM StoreCartItem WHERE cartId=? AND variantId=?")
        .get(cartId, row.variantId) as { id: string; quantity: number } | undefined;
      const current = existing?.quantity ?? 0;
      const mergeQty = Math.max(0, Math.min(row.quantity, 20 - current, variant.available - current));
      if (mergeQty) {
        if (existing) connection.prepare("UPDATE StoreCartItem SET quantity=quantity+? WHERE id=?").run(mergeQty, existing.id);
        else connection.prepare("INSERT INTO StoreCartItem(id,cartId,variantId,quantity) VALUES (?,?,?,?)")
          .run(randomUUID(), cartId, row.variantId, mergeQty);
        const remaining = row.quantity - mergeQty;
        if (remaining) connection.prepare("UPDATE StoreGuestCartItem SET quantity=? WHERE id=?").run(remaining, row.id);
        else connection.prepare("DELETE FROM StoreGuestCartItem WHERE id=?").run(row.id);
      }
    }
    connection.prepare("UPDATE StoreCart SET updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(cartId);
    connection.prepare("UPDATE StoreGuestCart SET updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(guestId);
    return (connection.prepare("SELECT COALESCE(SUM(quantity),0) AS count FROM StoreGuestCartItem WHERE guestCartId=?")
      .get(guestId) as { count: number }).count;
  });
  return { remainingCount: merge.immediate() };
}

export type CheckoutInput = { customerName: string; phone: string; addressLine1: string; city: string; paymentMethod: "COD" | "BANK_TRANSFER" | "SIMULATED"; notes?: string;
  addressId?: string; district?: string; shippingMethod?: "STANDARD" | "EXPRESS"; proof?: Buffer; simulation?: "success" | "failure"; couponCode?: string };
export function checkoutRates() {
  return storeDb().prepare("SELECT zone,method,fee,freeFrom,active FROM StoreShippingRate").all() as ShippingRate[];
}
export function checkoutSimulationEnabled() { return process.env.NODE_ENV === "development"; }
export function checkoutPromotionQuote(user: StoreUser, code: unknown, method: "STANDARD" | "EXPRESS", addressId?: string, districtInput?: string) {
  const connection = storeDb();
  const address = addressId ? listAddresses(user.id).find(item => item.id === addressId) : undefined;
  if (addressId && !address) throw new InputError("Choose one of your saved delivery addresses.", 404);
  const district = address?.district ?? districtInput?.trim() ?? "";
  const lines = checkoutLines(connection, cartIdFor(user.id));
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const baseShipping = checkoutShipping(subtotal, method, checkoutRates(), district);
  if (baseShipping === null) throw new InputError("This shipping method is unavailable for your district.", 409);
  const promotion = quotePromotion(connection, user, lines, subtotal, baseShipping, code);
  const discount = Math.min(subtotal, promotion?.discount ?? 0);
  const shipping = promotion?.shipping ?? baseShipping;
  return { subtotal, discount, shipping, total: Math.max(0, subtotal - discount) + shipping, promotion };
}
export function placeOrder(user: StoreUser, input: CheckoutInput, clientKey: string = randomUUID()) {
  const method = input.shippingMethod ?? "STANDARD";
  if (method !== "STANDARD" && method !== "EXPRESS") throw new InputError("Choose a shipping method.");
  if (input.paymentMethod === "SIMULATED" ? !checkoutSimulationEnabled() || !["success", "failure"].includes(input.simulation ?? "")
    : input.paymentMethod !== "COD" && input.paymentMethod !== "BANK_TRANSFER") throw new InputError("Choose a supported payment method.");
  if (input.paymentMethod === "BANK_TRANSFER" && !input.proof) throw new InputError("Upload the bank transfer slip before placing this order.");
  if (input.proof && (input.paymentMethod !== "BANK_TRANSFER" || input.proof.length > 2097152)) throw new InputError("Invalid transfer proof.");
  if (!/^[a-z0-9-]{16,80}$/i.test(clientKey)) throw new InputError("Refresh checkout and try placing your order again.");
  const notes = (input.notes ?? "").trim();
  if (notes.length > 500) throw new InputError("Keep delivery notes under 500 characters.");
  const connection = storeDb();
  const cartId = cartIdFor(user.id);
  const orderId = randomUUID();
  const orderNumber = `FT-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
  const save = connection.transaction(() => {
    const previous = connection.prepare("SELECT orderId FROM StoreCheckoutKey WHERE userId=? AND clientKey=?").get(user.id, clientKey) as
      { orderId: string } | undefined;
    if (previous) return previous.orderId;
    const address = input.addressId ? listAddresses(user.id).find(row => row.id === input.addressId) : undefined;
    if (input.addressId && !address) throw new InputError("Choose one of your saved delivery addresses.", 404);
    const customerName = address?.recipientName ?? input.customerName.trim();
    const phone = address?.phone ?? input.phone.trim();
    const addressLine1 = address?.addressLine1 ?? input.addressLine1.trim();
    const city = address?.city ?? input.city.trim();
    if (customerName.length < 2 || customerName.length > 100 || !isValidPhone(phone) ||
        addressLine1.length < 5 || addressLine1.length > 300 || city.length < 2 || city.length > 100) {
      throw new InputError("Enter a name, phone number, delivery address and city.");
    }
    if (input.paymentMethod === "SIMULATED" && input.simulation === "failure") {
      throw new InputError("Development payment declined. Your cart was kept.", 402);
    }
    const rows = checkoutLines(connection, cartId);
    const cartCount = connection.prepare("SELECT COUNT(*) AS count FROM StoreCartItem WHERE cartId=?").get(cartId) as { count: number };
    if (rows.length !== cartCount.count) throw new InputError("Your cart contains an unavailable item.", 409);
    if (!rows.length) throw new InputError("Your cart is empty.", 409);
    for (const item of rows) if (item.quantity > item.available) throw new InputError(`${item.name} (${item.size}) no longer has enough stock.`, 409);
    const subtotal = rows.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const district = address?.district ?? input.district?.trim() ?? "";
    if (district.length > 100) throw new InputError("Enter a valid delivery district.");
    const baseShipping = checkoutShipping(subtotal, method, checkoutRates(), district);
    if (baseShipping === null) throw new InputError("This shipping method is unavailable for your district.", 409);
    const promotion = quotePromotion(connection, user, rows, subtotal, baseShipping, input.couponCode);
    const discount = Math.min(subtotal, promotion?.discount ?? 0);
    const shipping = promotion?.shipping ?? baseShipping;
    connection.prepare(`INSERT INTO StoreOrder
      (id,orderNumber,userId,orderStatus,fulfillmentStatus,paymentMethod,paymentStatus,customerName,phone,addressLine1,city,subtotal,discount,shipping,total,notes)
      VALUES (?,?,?,'CONFIRMED','UNFULFILLED',?,?,?,?,?,?,?,?,?,?,?)`)
      .run(orderId, orderNumber, user.id, input.paymentMethod, input.paymentMethod === "SIMULATED" ? "PAID" : "PENDING", customerName, phone, addressLine1, city, subtotal, discount, shipping, Math.max(0, subtotal - discount) + shipping, notes);
    if (promotion) recordPromotion(connection, user, orderId, promotion);
    connection.prepare("INSERT INTO StoreOrderDelivery VALUES (?,?,?,?)").run(orderId, method,
      JSON.stringify({ customerName, phone, addressLine1, city, addressLine2: address?.addressLine2,
        district, province: address?.province, postalCode: address?.postalCode, country: address?.country }),
      input.proof ?? null);
    const insertItem = connection.prepare(`INSERT INTO StoreOrderItem
      (id,orderId,productId,variantId,productName,sku,size,color,quantity,unitPrice,lineTotal) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    const reserve = connection.prepare("UPDATE StoreVariant SET reserved=reserved+? WHERE id=? AND onHand-reserved>=?");
    for (const item of rows) {
      insertItem.run(randomUUID(), orderId, item.productId, item.variantId, item.name, item.sku, item.size, item.color,
        item.quantity, item.price, item.price * item.quantity);
      if (reserve.run(item.quantity, item.variantId, item.quantity).changes !== 1) throw new InputError("Stock changed while placing your order. Review your cart and try again.", 409);
      notifyLowStock(connection,item.variantId);
      connection.prepare(`INSERT INTO StoreStockReservation(id,orderId,variantId,quantity,status) VALUES (?,?,?,?,'RESERVED')`)
        .run(randomUUID(), orderId, item.variantId, item.quantity);
    }
    connection.prepare("INSERT INTO StoreOrderHistory(id,orderId,actorId,kind,toStatus,note) VALUES (?,?,?,'ORDER_CREATED','CONFIRMED',?)")
      .run(randomUUID(), orderId, user.id, `Payment: ${input.paymentMethod}`);
    writeAudit(user.id,"ORDER_PLACED","ORDER",orderId,{toStatus:"CONFIRMED"});
    addNotification(connection,user.id,"ORDER_NEW","Order placed",`Your order ${orderNumber} has been received.`,`/account?section=orders`,orderId);
    notifyRoles(connection,["SUPER_ADMIN","ADMIN","MANAGER"],"ORDER_NEW","New customer order",`${orderNumber} · ${customerName}`,"/staff?view=orders",orderId);
    if(input.paymentMethod === "COD" || input.paymentMethod === "SIMULATED")
      notifyRoles(connection,["ORDER_PROCESSING"],"ORDER_NEW","New order ready to process",`${orderNumber} · ${customerName}`,"/staff?view=orders",orderId);
    connection.prepare("INSERT INTO StoreCheckoutKey(userId,clientKey,orderId) VALUES (?,?,?)").run(user.id, clientKey, orderId);
    connection.prepare("DELETE FROM StoreCartItem WHERE cartId=?").run(cartId);
    return orderId;
  });
  return getOrder(user.id, save.immediate());
}
export function getOrder(userId: string, orderId: string): StoreOrderView {
  const connection = storeDb();
  const order = connection.prepare(`SELECT id,orderNumber,orderStatus,fulfillmentStatus,paymentMethod,paymentStatus,
    customerName,phone,addressLine1,city,subtotal,discount,shipping,total,notes,createdAt FROM StoreOrder WHERE id=? AND userId=?`)
    .get(orderId, userId) as Omit<StoreOrderView, "items" | "history"> | undefined;
  if (!order) throw new InputError("Order not found.", 404);
  const items = connection.prepare(`SELECT id,productId,productName,sku,size,color,quantity,unitPrice,lineTotal
    FROM StoreOrderItem WHERE orderId=?`).all(orderId) as StoreOrderView["items"];
  const history = connection.prepare(`SELECT kind,fromStatus,toStatus,note,createdAt FROM StoreOrderHistory WHERE orderId=? ORDER BY createdAt,rowid`).all(orderId) as StoreOrderView["history"];
  const promotion = connection.prepare(`SELECT codeSnapshot AS code,nameSnapshot AS name,kindSnapshot AS kind,discountAmount,shippingDiscount
    FROM StorePromotionRedemption WHERE orderId=?`).get(orderId) as StoreOrderView["promotion"] | undefined;
  return { ...order, items, history, promotion: promotion ?? null };
}
export function customerOrders(userId: string) {
  const connection = storeDb();
  const orders = connection.prepare(`SELECT id,orderNumber,orderStatus,fulfillmentStatus,paymentMethod,paymentStatus,total,createdAt
    FROM StoreOrder WHERE userId=? ORDER BY createdAt DESC`).all(userId) as Record<string, unknown>[];
  return orders.map(order => ({ ...order,
    items: connection.prepare("SELECT id,productId,productName,sku,size,color,quantity,unitPrice,lineTotal FROM StoreOrderItem WHERE orderId=?").all(order.id as string) }));
}
export function cancelOrder(userId: string, orderId: string) {
  const connection = storeDb();
  const cancel = connection.transaction(() => {
    const order = connection.prepare(`SELECT orderStatus,fulfillmentStatus,paymentStatus FROM StoreOrder
      WHERE id=? AND userId=?`).get(orderId, userId) as { orderStatus: string; fulfillmentStatus: string; paymentStatus: string } | undefined;
    if (!order) throw new InputError("Order not found.", 404);
    if (order.orderStatus === "CANCELLED") throw new InputError("This order is already cancelled.", 409);
    if (order.fulfillmentStatus !== "UNFULFILLED" || order.paymentStatus !== "PENDING") {
      throw new InputError("This order can no longer be cancelled online. Contact FITORA support.", 409);
    }
    const reservations = connection.prepare("SELECT variantId,quantity FROM StoreStockReservation WHERE orderId=? AND status='RESERVED'")
      .all(orderId) as { variantId: string; quantity: number }[];
    for (const reservation of reservations) {
      const released = connection.prepare("UPDATE StoreVariant SET reserved=reserved-? WHERE id=? AND reserved>=?")
        .run(reservation.quantity, reservation.variantId, reservation.quantity);
      if (released.changes !== 1) throw new InputError("Reserved stock could not be released safely.", 409);
      connection.prepare("UPDATE StoreStockReservation SET status='RELEASED' WHERE orderId=? AND variantId=? AND status='RESERVED'")
        .run(orderId, reservation.variantId);
    }
    connection.prepare("UPDATE StoreOrder SET orderStatus='CANCELLED',updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(orderId);
    connection.prepare(`INSERT INTO StoreOrderHistory(id,orderId,actorId,kind,fromStatus,toStatus,note)
      VALUES (?,?,?,'ORDER_STATUS','CONFIRMED','CANCELLED','Customer cancelled before processing')`)
      .run(randomUUID(), orderId, userId);
    writeAudit(userId,"ORDER_CANCELLED","ORDER",orderId,{fromStatus:"CONFIRMED",toStatus:"CANCELLED"});
  });
  cancel.immediate();
  return getOrder(userId, orderId);
}

export function inventoryList(): InventoryVariant[] {
  return storeDb().prepare(`SELECT v.id,v.sku,v.size,v.color,v.price,v.onHand,v.reserved,(v.onHand-v.reserved) AS available,
    p.id AS productId,p.name,p.category FROM StoreVariant v JOIN Product p ON p.id=v.productId ORDER BY p.name,v.size,v.color`).all() as InventoryVariant[];
}
export function receiveStock(user: StoreUser, variantId: string, quantity: number, reason: string) {
  requirePermission(user, "inventory.receive");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) throw new InputError("Enter a stock quantity from 1 to 10,000.");
  const note = reason.trim();
  if (note.length < 3 || note.length > 200) throw new InputError("Add a short reason for this stock receipt.");
  const connection = storeDb();
  const receive = connection.transaction(() => {
    const variant = connection.prepare("SELECT id FROM StoreVariant WHERE id=?").get(variantId);
    if (!variant) throw new InputError("Product option not found.", 404);
    connection.prepare("UPDATE StoreVariant SET onHand=onHand+? WHERE id=?").run(quantity, variantId);
    const movementId=randomUUID();
    connection.prepare(`INSERT INTO StoreInventoryMovement(id,variantId,actorId,kind,quantity,reason)
      VALUES (?,?,?,'RECEIVED',?,?)`).run(movementId, variantId, user.id, quantity, note);
    const sku=(connection.prepare("SELECT sku FROM StoreVariant WHERE id=?").get(variantId) as {sku:string}).sku;
    writeAudit(user.id,"RECEIVED","INVENTORY",movementId,{sku,quantity,kind:"RECEIVED"});
  });
  receive.immediate();
  return inventoryList();
}
export function staffOrderList(user?: StoreUser) {
  const connection = storeDb();
  const orders = connection.prepare(`SELECT o.id,o.orderNumber,o.orderStatus,o.fulfillmentStatus,o.paymentMethod,
    EXISTS(SELECT 1 FROM StoreOrderDelivery d WHERE d.orderId=o.id AND d.proof IS NOT NULL) AS hasProof,
    (SELECT method FROM StoreOrderDelivery WHERE orderId=o.id) AS shippingMethod,
    (SELECT addressSnapshot FROM StoreOrderDelivery WHERE orderId=o.id) AS addressSnapshot,
    o.paymentStatus,o.customerName,o.phone,o.addressLine1,o.city,o.total,o.createdAt,u.email
    FROM StoreOrder o JOIN StoreUser u ON u.id=o.userId
    WHERE (?=0 OR (o.orderStatus!='CANCELLED' AND o.fulfillmentStatus IN ('DISPATCHED','DELIVERED')))
    ORDER BY o.createdAt DESC LIMIT 200`).all(Number(user?.role === "DELIVERY")) as (Record<string, unknown> & { id: string; shippingMethod: string | null; addressSnapshot: string | null; hasProof: number })[];
  return orders.map(order => ({ ...order, items: connection.prepare(`SELECT productName,sku,size,color,quantity FROM StoreOrderItem WHERE orderId=?`)
    .all(order.id as string) }));
}
export function updateFulfillment(user: StoreUser, orderId: string, status: string) {
  const allowed = ["PICKING", "PACKED", "DISPATCHED", "DELIVERED"];
  if (!allowed.includes(status)) throw new InputError("Choose a valid fulfillment status.");
  requirePermission(user, status === "DELIVERED" ? "deliveries.update" : "orders.process");
  const connection = storeDb();
  const update = connection.transaction(() => {
    const order = connection.prepare("SELECT userId,orderNumber,orderStatus,fulfillmentStatus,paymentMethod,paymentStatus FROM StoreOrder WHERE id=?").get(orderId) as
      { userId:string;orderNumber:string;orderStatus: string; fulfillmentStatus: string; paymentMethod: string; paymentStatus: string } | undefined;
    if (!order || order.orderStatus === "CANCELLED") throw new InputError("Order not found or already cancelled.", 404);
    const transitions: Record<string, string[]> = { UNFULFILLED: ["PICKING"], PICKING: ["PACKED"], PACKED: ["DISPATCHED"], DISPATCHED: ["DELIVERED"] };
    if (!transitions[order.fulfillmentStatus]?.includes(status)) throw new InputError("This order cannot move to that status.", 409);
    if (status === "DISPATCHED") {
      if (order.paymentMethod !== "COD" && order.paymentStatus !== "PAID") throw new InputError("Verify payment before dispatch.", 409);
      const reservations = connection.prepare("SELECT variantId,quantity FROM StoreStockReservation WHERE orderId=? AND status='RESERVED'").all(orderId) as { variantId: string; quantity: number }[];
      for (const reservation of reservations) {
        const changed = connection.prepare("UPDATE StoreVariant SET onHand=onHand-?,reserved=reserved-? WHERE id=? AND reserved>=? AND onHand>=?")
          .run(reservation.quantity, reservation.quantity, reservation.variantId, reservation.quantity, reservation.quantity);
        if (changed.changes !== 1) throw new InputError("Reserved stock could not be dispatched safely.", 409);
        connection.prepare("UPDATE StoreStockReservation SET status='FULFILLED' WHERE orderId=? AND variantId=? AND status='RESERVED'")
          .run(orderId, reservation.variantId);
        connection.prepare(`INSERT INTO StoreInventoryMovement(id,variantId,actorId,kind,quantity,reason,referenceId)
          VALUES (?,?,?,'DISPATCHED',?,?,?)`).run(randomUUID(), reservation.variantId, user.id, -reservation.quantity, "Customer order dispatched", orderId);
      }
    }
    connection.prepare("UPDATE StoreOrder SET fulfillmentStatus=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(status, orderId);
    connection.prepare(`INSERT INTO StoreOrderHistory(id,orderId,actorId,kind,fromStatus,toStatus)
      VALUES (?,?,?,'FULFILLMENT',?,?)`).run(randomUUID(), orderId, user.id, order.fulfillmentStatus, status);
    writeAudit(user.id,"FULFILLMENT_UPDATED","ORDER",orderId,{fromStatus:order.fulfillmentStatus,toStatus:status});
    if(status==="DISPATCHED"||status==="DELIVERED")addNotification(connection,order.userId,status==="DISPATCHED"?"DISPATCHED":"DELIVERED",
      status==="DISPATCHED"?"Order dispatched":"Order delivered",`${order.orderNumber} was ${status.toLowerCase()}.`,"/account?section=orders",orderId);
  });
  update.immediate();
  return staffOrderList(user);
}
export function verifyBankTransfer(user: StoreUser, orderId: string) {
  requirePermission(user, "payments.verify");
  const connection = storeDb();
  const verify = connection.transaction(() => {
    const order = connection.prepare(`SELECT o.userId,o.orderNumber,o.paymentMethod,o.paymentStatus,o.orderStatus,
      EXISTS(SELECT 1 FROM StoreOrderDelivery d WHERE d.orderId=o.id AND d.proof IS NOT NULL) AS hasProof
      FROM StoreOrder o WHERE o.id=?`).get(orderId) as
      { userId:string;orderNumber:string;paymentMethod: string; paymentStatus: string; orderStatus: string; hasProof:number } | undefined;
    if (!order) throw new InputError("Order not found.", 404);
    if (order.orderStatus === "CANCELLED" || order.paymentMethod !== "BANK_TRANSFER" || order.paymentStatus !== "PENDING") throw new InputError("This transfer is not awaiting verification.", 409);
    if (!order.hasProof) throw new InputError("A transfer slip must be uploaded before payment can be verified.",409);
    connection.prepare("UPDATE StoreOrder SET paymentStatus='PAID',updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(orderId);
    connection.prepare(`INSERT INTO StoreOrderHistory(id,orderId,actorId,kind,fromStatus,toStatus,note)
      VALUES (?,?,?,'PAYMENT','PENDING','PAID','Bank transfer manually verified by staff')`)
      .run(randomUUID(), orderId, user.id);
    writeAudit(user.id,"PAYMENT_VERIFIED","ORDER",orderId,{fromStatus:"PENDING",toStatus:"PAID"});
    addNotification(connection,order.userId,"PAYMENT_UPDATE","Payment verified",`Payment for order ${order.orderNumber} has been verified.`,"/account?section=orders",orderId);
    notifyRoles(connection,["ORDER_PROCESSING"],"PAYMENT_VERIFIED","Order ready to process",`${order.orderNumber} · bank transfer verified`,"/staff?view=orders",orderId);
  });
  verify.immediate();
  return true;
}

export function createAdminUserFromEnvironment() {
  const email = process.env.FITORA_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.FITORA_ADMIN_PASSWORD;
  if (!email || !password) return { created: false, message: "Set FITORA_ADMIN_EMAIL and FITORA_ADMIN_PASSWORD to create the first admin." };
  const connection = storeDb();
  if (connection.prepare("SELECT 1 FROM StoreUser WHERE email=?").get(email)) return { created: false, message: "That account already exists; no changes were made." };
  if (password.length < 14) throw new Error("FITORA_ADMIN_PASSWORD must contain at least 14 characters.");
  const salt = randomBytes(16);
  return scrypt(password, salt).then(key => {
    const id = randomUUID();
    connection.prepare("INSERT INTO StoreUser(id,name,email,passwordHash,role) VALUES (?,?,?,?, 'SUPER_ADMIN')")
      .run(id, "FITORA Store Admin", email, `scrypt$32768$8$1$${salt.toString("hex")}$${key.toString("hex")}`);
    connection.prepare("UPDATE UserProfile SET ownerUserId=? WHERE id=1 AND ownerUserId IS NULL").run(id);
    return { created: true, message: "Super admin created." };
  });
}

export function authDestination(role: Role) {
  return role === "CUSTOMER" ? "/account" : role === "ADMIN" || role === "SUPER_ADMIN" ? "/admin" : "/staff";
}

export function issuePasswordReset(email: string) {
  const connection = storeDb();
  const user = connection.prepare("SELECT id,passwordHash FROM StoreUser WHERE email=? COLLATE NOCASE AND active=1")
    .get(email.trim()) as { id: string; passwordHash: string } | undefined;
  if (!user) return null;
  const token = randomBytes(32).toString("base64url");
  connection.transaction(() => {
    connection.prepare("DELETE FROM StorePasswordReset WHERE userId=?").run(user.id);
    connection.prepare("INSERT INTO StorePasswordReset(tokenHash,userId,passwordHash,expiresAt) VALUES (?,?,?,datetime('now','+30 minutes'))")
      .run(createHash("sha256").update(token).digest("hex"), user.id, user.passwordHash);
  }).immediate();
  return token;
}

export async function resetPassword(token: string, password: string) {
  const passwordError = passwordValidationError(password);
  if (passwordError) throw new InputError(passwordError);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new InputError("This reset link is invalid or expired.", 400);
  const hash = createHash("sha256").update(token).digest("hex");
  const connection = storeDb();
  const salt = randomBytes(16);
  const key = await scrypt(password, salt);
  connection.transaction(() => {
    const reset = connection.prepare(`SELECT r.userId FROM StorePasswordReset r JOIN StoreUser u ON u.id=r.userId
      WHERE r.tokenHash=? AND r.expiresAt>CURRENT_TIMESTAMP AND u.active=1 AND u.passwordHash=r.passwordHash`)
      .get(hash) as { userId: string } | undefined;
    if (!reset) throw new InputError("This reset link is invalid or expired.", 400);
    connection.prepare("UPDATE StoreUser SET passwordHash=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?")
      .run(`scrypt$32768$8$1$${salt.toString("hex")}$${key.toString("hex")}`, reset.userId);
    connection.prepare("DELETE FROM StoreSession WHERE userId=?").run(reset.userId);
    connection.prepare("DELETE FROM StorePasswordReset WHERE userId=?").run(reset.userId);
  }).immediate();
}
