import { randomUUID } from "node:crypto";
import { InputError } from "./http";
import { requirePermission, storeDb, type StoreUser } from "./store";

function ensure(){const db=storeDb();db.exec(`CREATE TABLE IF NOT EXISTS StoreReview(
  id TEXT PRIMARY KEY,userId TEXT NOT NULL REFERENCES StoreUser(id),productId TEXT NOT NULL REFERENCES Product(id),
  orderItemId TEXT NOT NULL UNIQUE REFERENCES StoreOrderItem(id),rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
  moderationNote TEXT NOT NULL DEFAULT '',createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX IF NOT EXISTS store_review_product ON StoreReview(productId,status,createdAt DESC);`);return db;}
export function productReviewData(productId:string,user?:StoreUser){
  const db=ensure();
  if(!db.prepare("SELECT 1 FROM Product p JOIN StoreProductMeta m ON m.productId=p.id WHERE p.id=? AND m.published=1 AND m.archived=0").get(productId))throw new InputError("Product not found.",404);
  const summary=db.prepare("SELECT ROUND(AVG(rating),1) AS average,COUNT(*) AS count FROM StoreReview WHERE productId=? AND status='APPROVED'").get(productId) as {average:number|null;count:number};
  const viewerId=user?.role==="CUSTOMER"&&user.active?user.id:"";
  const reviews=(db.prepare(`SELECT r.id,r.rating,r.title,r.body,r.createdAt,u.name AS customerName,CASE WHEN r.userId=? THEN 1 ELSE 0 END AS isOwn FROM StoreReview r JOIN StoreUser u ON u.id=r.userId
    WHERE r.productId=? AND r.status='APPROVED' ORDER BY r.createdAt DESC LIMIT 50`).all(viewerId,productId) as {id:string;rating:number;title:string;body:string;createdAt:string;customerName:string;isOwn:number}[])
    .map(review=>({...review,isOwn:Boolean(review.isOwn)}));
  const eligible=user?.role==="CUSTOMER"&&user.active?db.prepare(`SELECT i.id AS orderItemId,i.productName,i.size,i.color,o.orderNumber
    FROM StoreOrderItem i JOIN StoreOrder o ON o.id=i.orderId LEFT JOIN StoreReview r ON r.orderItemId=i.id
    WHERE o.userId=? AND i.productId=? AND o.orderStatus!='CANCELLED' AND o.paymentStatus='PAID' AND o.fulfillmentStatus='DELIVERED'
    AND (r.id IS NULL OR (r.userId=? AND r.status IN ('PENDING','REJECTED'))) ORDER BY o.createdAt DESC`).all(user.id,productId,user.id):[];
  const own=user?.role==="CUSTOMER"&&user.active?db.prepare(`SELECT id,orderItemId,rating,title,body,createdAt,updatedAt FROM StoreReview WHERE userId=? AND productId=? ORDER BY updatedAt DESC`).all(user.id,productId):[];
  return {...summary,reviews,eligible,own};
}
export function saveReview(user:StoreUser,input:Record<string,unknown>){
  if(!user.active||user.role!=="CUSTOMER")throw new InputError("Customer account required.",403);
  const orderItemId=typeof input.orderItemId==="string"?input.orderItemId:"";const rating=Number(input.rating);
  const title=typeof input.title==="string"?input.title.trim():"";const body=typeof input.body==="string"?input.body.trim():"";
  if(!orderItemId||!Number.isInteger(rating)||rating<1||rating>5||title.length>100||body.length<10||body.length>2000)throw new InputError("Enter a 1–5 star rating and a review between 10 and 2,000 characters.");
  const db=ensure();const item=db.prepare(`SELECT i.productId FROM StoreOrderItem i JOIN StoreOrder o ON o.id=i.orderId WHERE i.id=? AND o.userId=?
    AND o.orderStatus!='CANCELLED' AND o.paymentStatus='PAID' AND o.fulfillmentStatus='DELIVERED'`).get(orderItemId,user.id) as {productId:string}|undefined;
  if(!item)throw new InputError("A verified delivered purchase is required to review this product.",403);
  const current=db.prepare("SELECT id,userId,status FROM StoreReview WHERE orderItemId=?").get(orderItemId) as {id:string;userId:string;status:string}|undefined;
  if(current){if(current.userId!==user.id||!['PENDING','REJECTED'].includes(current.status))throw new InputError("This purchase already has a review that cannot be edited.",409);
    db.prepare("UPDATE StoreReview SET rating=?,title=?,body=?,status='PENDING',moderationNote='',updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(rating,title,body,current.id);return current.id;}
  const id=randomUUID();db.prepare("INSERT INTO StoreReview(id,userId,productId,orderItemId,rating,title,body) VALUES (?,?,?,?,?,?,?)").run(id,user.id,item.productId,orderItemId,rating,title,body);return id;
}
export function reviewQueue(user:StoreUser){requirePermission(user,"reviews.moderate");const db=ensure();return db.prepare(`SELECT r.*,u.name AS customerName,u.email AS customerEmail,p.name AS productName,o.orderNumber
  FROM StoreReview r JOIN StoreUser u ON u.id=r.userId JOIN Product p ON p.id=r.productId JOIN StoreOrderItem i ON i.id=r.orderItemId JOIN StoreOrder o ON o.id=i.orderId
  ORDER BY CASE r.status WHEN 'PENDING' THEN 0 ELSE 1 END,r.updatedAt DESC LIMIT 300`).all();}
export function moderateReview(user:StoreUser,id:string,input:Record<string,unknown>){requirePermission(user,"reviews.moderate");const db=ensure();const status=input.status;
  if(status!=="APPROVED"&&status!=="REJECTED")throw new InputError("Choose approve or reject.");const note=typeof input.note==="string"?input.note.trim().slice(0,300):"";
  const result=db.prepare("UPDATE StoreReview SET status=?,moderationNote=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(status,note,id);
  if(!result.changes&&!db.prepare("SELECT 1 FROM StoreReview WHERE id=?").get(id))throw new InputError("Review not found.",404);
  return {ok:true};}
