import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { InputError } from "./http";
import type { StoreUser } from "./store";

type PromoKind = "PERCENT" | "FIXED" | "FREE_SHIPPING";
type Line = { productId: string; name: string; category: string; quantity: number; price: number };
type Promotion = { id: string; code: string | null; name: string; kind: PromoKind; value: number; minimumSubtotal: number;
  startsAt: string | null; expiresAt: string | null; totalLimit: number | null; perCustomerLimit: number | null;
  productIds: string; categories: string; automatic: number; active: number };
export type PromotionQuote = { promotionId: string; code: string; name: string; kind: PromoKind; discount: number; shipping: number; shippingDiscount: number; savings: number };

function parseList(value: unknown, label: string) {
  if (value === undefined || value === null || value === "") return [] as string[];
  const parts = Array.isArray(value) ? value : String(value).split(",");
  if (parts.length > 100 || parts.some(item => typeof item !== "string" || item.trim().length > 120)) throw new InputError(`Check the ${label} restrictions.`);
  return [...new Set(parts.map(item => String(item).trim()).filter(Boolean))];
}
function validDate(value: unknown, label: string) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new InputError(`Enter a valid ${label} date.`);
  return new Date(value).toISOString();
}
function normalizeCode(value: unknown) {
  if (typeof value !== "string") throw new InputError("Enter a coupon code.");
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) throw new InputError("Coupon codes must be 3–32 letters, numbers, dashes or underscores.");
  return code;
}

export function savePromotion(connection: Database.Database, input: Record<string, unknown>, id?: string) {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 100) : "";
  const automatic = input.automatic === true;
  const kind = input.kind;
  const code = automatic ? null : normalizeCode(input.code);
  const value = Number(input.value ?? 0);
  const minimumSubtotal = Number(input.minimumSubtotal ?? 0);
  const totalLimit = input.totalLimit === "" || input.totalLimit === undefined || input.totalLimit === null ? null : Number(input.totalLimit);
  const perCustomerLimit = input.perCustomerLimit === "" || input.perCustomerLimit === undefined || input.perCustomerLimit === null ? null : Number(input.perCustomerLimit);
  if (name.length < 2 || !["PERCENT", "FIXED", "FREE_SHIPPING"].includes(String(kind)) || !Number.isSafeInteger(value) || value < 0 ||
      (kind === "PERCENT" && (value < 1 || value > 100)) || (kind === "FIXED" && value < 1) ||
      !Number.isSafeInteger(minimumSubtotal) || minimumSubtotal < 0 ||
      (totalLimit !== null && (!Number.isSafeInteger(totalLimit) || totalLimit < 1)) ||
      (perCustomerLimit !== null && (!Number.isSafeInteger(perCustomerLimit) || perCustomerLimit < 1))) {
    throw new InputError("Check the promotion name, discount and limits.");
  }
  const startsAt = validDate(input.startsAt, "start"); const expiresAt = validDate(input.expiresAt, "expiry");
  if (startsAt && expiresAt && Date.parse(expiresAt) <= Date.parse(startsAt)) throw new InputError("Expiry must be after the start date.");
  const products = JSON.stringify(parseList(input.productIds, "product"));
  const categories = JSON.stringify(parseList(input.categories, "category"));
  const active = input.active === false ? 0 : 1;
  try {
    if (id) {
      const existing = connection.prepare("SELECT id FROM StorePromotion WHERE id=?").get(id);
      if (!existing) throw new InputError("Promotion not found.", 404);
      connection.prepare(`UPDATE StorePromotion SET code=?,name=?,kind=?,value=?,minimumSubtotal=?,startsAt=?,expiresAt=?,totalLimit=?,perCustomerLimit=?,
        productIds=?,categories=?,automatic=?,active=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?`)
        .run(code, name, kind, value, minimumSubtotal, startsAt, expiresAt, totalLimit, perCustomerLimit, products, categories, automatic ? 1 : 0, active, id);
      return id;
    }
    const newId = randomUUID();
    connection.prepare(`INSERT INTO StorePromotion(id,code,name,kind,value,minimumSubtotal,startsAt,expiresAt,totalLimit,perCustomerLimit,productIds,categories,automatic,active)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(newId, code, name, kind, value, minimumSubtotal, startsAt, expiresAt, totalLimit, perCustomerLimit,
      products, categories, automatic ? 1 : 0, active);
    return newId;
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError("That coupon code is already in use.", 409);
  }
}

export function listPromotions(connection: Database.Database) {
  const rows = connection.prepare(`SELECT p.*, (SELECT COUNT(*) FROM StorePromotionRedemption r WHERE r.promotionId=p.id) AS uses,
    (SELECT MAX(createdAt) FROM StorePromotionRedemption r WHERE r.promotionId=p.id) AS lastUsed
    FROM StorePromotion p ORDER BY p.createdAt DESC`).all() as (Promotion & { uses: number; lastUsed: string | null })[];
  return rows.map(row => ({ ...row, productIds: JSON.parse(row.productIds) as string[], categories: JSON.parse(row.categories) as string[],
    redemptions: connection.prepare(`SELECT r.codeSnapshot,r.nameSnapshot,r.kindSnapshot,r.discountAmount,r.shippingDiscount,r.createdAt,u.name AS customerName,u.email,o.orderNumber
      FROM StorePromotionRedemption r JOIN StoreUser u ON u.id=r.userId JOIN StoreOrder o ON o.id=r.orderId
      WHERE r.promotionId=? ORDER BY r.createdAt DESC LIMIT 100`).all(row.id) }));
}

function failure(promotion: Promotion, now: number, subtotal: number, userId: string, connection: Database.Database): string | null {
  if (!promotion.active) return "This promotion is inactive.";
  if (promotion.startsAt && Date.parse(promotion.startsAt) > now) return "This promotion has not started yet.";
  if (promotion.expiresAt && Date.parse(promotion.expiresAt) <= now) return "This coupon has expired.";
  if (subtotal < promotion.minimumSubtotal) return `Spend LKR ${promotion.minimumSubtotal} to use this promotion.`;
  if (promotion.totalLimit !== null && Number((connection.prepare("SELECT COUNT(*) AS n FROM StorePromotionRedemption WHERE promotionId=?").get(promotion.id) as {n:number}).n) >= promotion.totalLimit) return "This coupon has reached its usage limit.";
  if (promotion.perCustomerLimit !== null && Number((connection.prepare("SELECT COUNT(*) AS n FROM StorePromotionRedemption WHERE promotionId=? AND userId=?").get(promotion.id,userId) as {n:number}).n) >= promotion.perCustomerLimit) return "You have reached this coupon's usage limit.";
  return null;
}

function evaluate(promotion: Promotion, lines: Line[], subtotal: number, shipping: number) {
  let productIds: string[]; let categories: string[];
  try { productIds = JSON.parse(promotion.productIds); categories = JSON.parse(promotion.categories); }
  catch { return null; }
  const eligible = lines.filter(line => (!productIds.length || productIds.includes(line.productId)) &&
    (!categories.length || categories.includes(line.category)));
  const eligibleSubtotal = eligible.reduce((total, line) => total + line.price * line.quantity, 0);
  if (!eligibleSubtotal) return null;
  const discount = promotion.kind === "PERCENT" ? Math.floor(eligibleSubtotal * promotion.value / 100) :
    promotion.kind === "FIXED" ? Math.min(eligibleSubtotal, promotion.value) : 0;
  const savedShipping = promotion.kind === "FREE_SHIPPING" ? shipping : 0;
  if (!discount && !savedShipping) return null;
  return { promotionId: promotion.id, code: promotion.code ?? "", name: promotion.name, kind: promotion.kind,
    discount, shipping: Math.max(0, shipping - savedShipping), shippingDiscount: savedShipping, savings: discount + savedShipping } as PromotionQuote;
}

export function quotePromotion(connection: Database.Database, user: StoreUser, lines: Line[], subtotal: number,
  shipping: number, rawCode: unknown, now = Date.now()) {
  if (!lines.length || subtotal <= 0) throw new InputError("Your cart is empty.", 409);
  if (typeof rawCode === "string" && rawCode.trim()) {
    const code = normalizeCode(rawCode);
    const promotion = connection.prepare("SELECT * FROM StorePromotion WHERE code=? AND automatic=0").get(code) as Promotion | undefined;
    if (!promotion) throw new InputError("We couldn't find that coupon code.", 404);
    const invalid = failure(promotion, now, subtotal, user.id, connection);
    if (invalid) throw new InputError(invalid, 409);
    const quote = evaluate(promotion, lines, subtotal, shipping);
    if (!quote) throw new InputError("This coupon doesn't apply to the items in your cart.", 409);
    return quote;
  }
  const candidates = connection.prepare("SELECT * FROM StorePromotion WHERE active=1 AND automatic=1 ORDER BY createdAt DESC").all() as Promotion[];
  return candidates.filter(p => !failure(p, now, subtotal, user.id, connection)).map(p => evaluate(p, lines, subtotal, shipping))
    .filter((p): p is PromotionQuote => !!p).sort((a, b) => b.savings - a.savings || a.name.localeCompare(b.name))[0] ?? null;
}

export function recordPromotion(connection: Database.Database, user: StoreUser, orderId: string, quote: PromotionQuote) {
  connection.prepare(`INSERT INTO StorePromotionRedemption(id,promotionId,userId,orderId,codeSnapshot,nameSnapshot,kindSnapshot,discountAmount,shippingDiscount)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(randomUUID(), quote.promotionId, user.id, orderId, quote.code, quote.name, quote.kind, quote.discount, quote.shippingDiscount);
}

export function checkoutLines(connection: Database.Database, cartId: string) {
  return connection.prepare(`SELECT ci.variantId,ci.quantity,v.productId,v.sku,v.size,v.color,v.price,(v.onHand-v.reserved) AS available,
    p.name,p.category FROM StoreCartItem ci JOIN StoreVariant v ON v.id=ci.variantId JOIN Product p ON p.id=v.productId
    JOIN StoreProductMeta m ON m.productId=p.id WHERE ci.cartId=? AND v.active=1 AND m.published=1 AND m.archived=0`).all(cartId) as
    (Line & { variantId:string; sku:string; size:string; color:string; available:number })[];
}
