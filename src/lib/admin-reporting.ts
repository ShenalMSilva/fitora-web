import { model } from "./ai-model";
import { InputError } from "./http";
import { requirePermission,storeDb,type StoreUser } from "./store";
import { ensureAuditLog,requireAuditAdmin } from "./audit-log";

export type ReportRange={from:string;to:string};
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
function exists(db:ReturnType<typeof storeDb>,name:string){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
function validDay(value:string){if(!dayPattern.test(value))return false;const date=new Date(value+"T00:00:00Z");return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;}
export function reportRange(from?:string,to?:string):ReportRange{
  const today=new Date().toISOString().slice(0,10);const start=new Date(Date.now()-29*86400000).toISOString().slice(0,10);
  const range={from:from||start,to:to||today};if(!validDay(range.from)||!validDay(range.to)||range.from>range.to)throw new InputError("Choose valid report dates.");
  const span=(Date.parse(range.to+"T00:00:00Z")-Date.parse(range.from+"T00:00:00Z"))/86400000;if(span>366)throw new InputError("Choose a date range of up to one year.");return range;
}
function reportPermission(user:StoreUser){requirePermission(user,"reports.read");}
function hasManualRefunds(db:ReturnType<typeof storeDb>){return exists(db,"StoreManualRefund")&&exists(db,"StoreReturn");}

export function recentOrderVolume(user: StoreUser) {
  reportPermission(user);
  return storeDb().prepare(`
    WITH RECURSIVE days(day) AS (
      SELECT date('now', '-6 days')
      UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < date('now')
    ), volume AS (
      SELECT date(createdAt) AS day, count(*) AS total
      FROM StoreOrder
      WHERE createdAt >= date('now', '-6 days') AND orderStatus != 'CANCELLED'
      GROUP BY date(createdAt)
    )
    SELECT days.day, coalesce(volume.total, 0) AS total
    FROM days LEFT JOIN volume USING(day) ORDER BY days.day
  `).all() as { day: string; total: number }[];
}

export function adminDashboard(user:StoreUser){
  reportPermission(user);const db=storeDb();
  const lowTable=exists(db,"StoreStockThreshold");const pendingReturns=exists(db,"StoreReturn")?
    Number((db.prepare("SELECT count(*) AS count FROM StoreReturn WHERE status NOT IN ('CLOSED','REJECTED')").get() as {count:number}).count):0;
  const low=Number((db.prepare(`SELECT count(*) AS count FROM StoreVariant v ${lowTable?"LEFT JOIN StoreStockThreshold t ON t.variantId=v.id":""}
    WHERE v.active=1 AND v.onHand-v.reserved<=${lowTable?"coalesce(t.threshold,5)":"5"}`).get() as {count:number}).count);
  const orders=db.prepare(`SELECT count(*) AS total,
    coalesce(sum(orderStatus!='CANCELLED' AND fulfillmentStatus!='DELIVERED'),0) AS pending,
    coalesce(sum(paymentStatus='PENDING' AND orderStatus!='CANCELLED'),0) AS pendingPayments
    FROM StoreOrder`).get() as {total:number;pending:number;pendingPayments:number};
  const customers=(db.prepare("SELECT count(*) AS count FROM StoreUser WHERE role='CUSTOMER'").get() as {count:number}).count;
  const products=(db.prepare("SELECT count(*) AS count FROM Product p JOIN StoreProductMeta m ON m.productId=p.id WHERE m.archived=0").get() as {count:number}).count;
  const staff=(db.prepare("SELECT count(*) AS count FROM StoreUser WHERE role IN ('MANAGER','INVENTORY','ORDER_PROCESSING','SUPPORT','DELIVERY') AND active=1").get() as {count:number}).count;
  const refundJoin=hasManualRefunds(db)?",coalesce((SELECT sum(f.amount) FROM StoreManualRefund f),0) AS refunds":"";
  const paid=db.prepare(`SELECT coalesce(sum(total),0) AS total ${refundJoin} FROM StoreOrder WHERE paymentStatus='PAID' AND orderStatus!='CANCELLED'`).get() as {total:number;refunds?:number};
  const ai=(db.prepare("SELECT count(*) AS total,coalesce(sum(status='success'),0) AS success,coalesce(sum(status='failed'),0) AS failed,coalesce(sum(cacheHits),0) AS cacheHits FROM TryOnResult WHERE date(createdAt)=date('now')").get() as {total:number;success:number;failed:number;cacheHits:number});
  const netSales=Math.max(0,paid.total-(paid.refunds??0));
  const topSelling=db.prepare(`SELECT p.id,p.name,p.price,p.imagePath,sum(i.quantity) AS units
    FROM StoreOrderItem i JOIN StoreOrder o ON o.id=i.orderId JOIN Product p ON p.id=i.productId
    WHERE o.paymentStatus='PAID' AND o.orderStatus!='CANCELLED' AND date(o.createdAt)>=date('now','-29 days')
    GROUP BY p.id,p.name,p.price,p.imagePath ORDER BY units DESC,sum(i.lineTotal) DESC LIMIT 4`).all() as
    {id:string;name:string;price:number;imagePath:string;units:number}[];
  const recentReviews=exists(db,"StoreReview")?db.prepare(`SELECT r.id,r.rating,r.title,r.body,r.createdAt,p.name AS productName,p.imagePath
    FROM StoreReview r JOIN Product p ON p.id=r.productId WHERE r.status='APPROVED'
    ORDER BY r.createdAt DESC LIMIT 3`).all() as
    {id:string;rating:number;title:string;body:string;createdAt:string;productName:string;imagePath:string}[]:[];
  return {metrics:{sales:netSales,orders:orders.total,customers,products,pendingOrders:orders.pending,pendingPayments:orders.pendingPayments,lowStock:low,
    pendingReturns,activeStaff:staff,aiGenerations:ai.total,aiSuccessful:ai.success,aiFailed:ai.failed},recentActivity:recentActivity(db,12),topSelling,recentReviews,
    seededCatalogue:db.prepare("SELECT 1 FROM Product WHERE id IN ('lifting-division-jersey','training-tank','oversized-logo-tee') LIMIT 1").get()!=null};
}

type ActivityRow={id:string;actor:string;action:string;entityType:string;entityId:string;changes:string;createdAt:string};
function recentActivity(db:ReturnType<typeof storeDb>,limit=50){
  const audit=ensureAuditLog();
  const rows=audit.prepare(`SELECT a.id,u.name AS actor,a.action,a.entityType,a.entityId,a.changes,a.createdAt
      FROM StoreAuditLog a JOIN StoreUser u ON u.id=a.actorId
    UNION ALL
    SELECT s.id,u.name,'TASK_'||s.kind,'TASK',s.subjectId,'{}',s.createdAt FROM StoreStaffActivity s JOIN StoreUser u ON u.id=s.actorId
      WHERE s.kind IN ('TASK_ASSIGNED','TASK_STATUS')
    ORDER BY 7 DESC LIMIT ?`).all(limit) as ActivityRow[];
  return rows.map(row=>({...row,changes:safeJson(row.changes)}));
}
function safeJson(value:string){try{return JSON.parse(value) as Record<string,unknown>;}catch{return {};}}

export function adminReports(user:StoreUser,range:ReportRange,group:"day"|"week"|"month"="day"){
  reportPermission(user);const db=storeDb();const key=group==="week"?"strftime('%Y-W%W',createdAt)":group==="month"?"strftime('%Y-%m',createdAt)":"date(createdAt)";
  const sales=db.prepare(`SELECT ${key} AS period,count(*) AS orders,coalesce(sum(total),0) AS grossSales
    FROM StoreOrder WHERE paymentStatus='PAID' AND orderStatus!='CANCELLED' AND date(createdAt) BETWEEN ? AND ? GROUP BY period ORDER BY period`).all(range.from,range.to);
  const salesByProduct=db.prepare(`SELECT i.productName AS product,sum(i.quantity) AS units,coalesce(sum(i.lineTotal),0) AS grossSales
    FROM StoreOrderItem i JOIN StoreOrder o ON o.id=i.orderId WHERE o.paymentStatus='PAID' AND o.orderStatus!='CANCELLED'
      AND date(o.createdAt) BETWEEN ? AND ? GROUP BY i.productId,i.productName ORDER BY grossSales DESC,units DESC LIMIT 100`).all(range.from,range.to);
  const ordersByStatus=db.prepare(`SELECT orderStatus,paymentStatus,fulfillmentStatus,count(*) AS count FROM StoreOrder
    WHERE date(createdAt) BETWEEN ? AND ? GROUP BY orderStatus,paymentStatus,fulfillmentStatus ORDER BY count DESC`).all(range.from,range.to);
  const inventory= db.prepare(`SELECT count(*) AS variants,coalesce(sum(onHand),0) AS onHand,coalesce(sum(reserved),0) AS reserved,
      coalesce(sum(onHand-reserved),0) AS available FROM StoreVariant WHERE active=1`).get();
  const movements=db.prepare(`SELECT m.kind,m.quantity,m.createdAt,v.sku,p.name AS product,u.name AS actor FROM StoreInventoryMovement m
    JOIN StoreVariant v ON v.id=m.variantId JOIN Product p ON p.id=v.productId LEFT JOIN StoreUser u ON u.id=m.actorId
    WHERE date(m.createdAt) BETWEEN ? AND ? ORDER BY m.createdAt DESC LIMIT 500`).all(range.from,range.to);
  const newCustomers=db.prepare(`SELECT date(createdAt) AS period,count(*) AS count FROM StoreUser WHERE role='CUSTOMER' AND date(createdAt) BETWEEN ? AND ? GROUP BY period ORDER BY period`).all(range.from,range.to);
  const bestSelling=salesByProduct;
  const categories=db.prepare(`SELECT p.category,sum(i.quantity) AS units,coalesce(sum(i.lineTotal),0) AS grossSales FROM StoreOrderItem i
    JOIN StoreOrder o ON o.id=i.orderId JOIN Product p ON p.id=i.productId WHERE o.paymentStatus='PAID' AND o.orderStatus!='CANCELLED'
      AND date(o.createdAt) BETWEEN ? AND ? GROUP BY p.category ORDER BY units DESC`).all(range.from,range.to);
  return {range,group,sales,salesByProduct,ordersByStatus,inventory,movements,newCustomers,bestSelling,popularCategories:categories,ai:aiReportData(db,range)};
}

function aiReportData(db:ReturnType<typeof storeDb>,range:ReportRange){
  const rows=db.prepare(`SELECT id,productId,model,status,errorMessage,usage,cacheHits,createdAt FROM TryOnResult
    WHERE date(createdAt) BETWEEN ? AND ? ORDER BY createdAt DESC LIMIT 500`).all(range.from,range.to) as
    {id:string;productId:string;model:string;status:string;errorMessage:string|null;usage:string|null;cacheHits:number;createdAt:string}[];
  const products=new Map((db.prepare("SELECT id,name FROM Product").all() as {id:string;name:string}[]).map(row=>[row.id,row.name]));
  const models=db.prepare(`SELECT model,count(*) AS total,coalesce(sum(status='success'),0) AS success,coalesce(sum(status='failed'),0) AS failed,
    coalesce(sum(cacheHits),0) AS cacheHits FROM TryOnResult WHERE date(createdAt) BETWEEN ? AND ? GROUP BY model ORDER BY total DESC`).all(range.from,range.to);
  let inputTokens=0,outputTokens=0,totalTokens=0,knownUsage=0;
  const usageRows=db.prepare(`SELECT usage FROM TryOnResult WHERE date(createdAt) BETWEEN ? AND ? AND usage IS NOT NULL`).all(range.from,range.to) as {usage:string}[];
  for(const row of usageRows){const usage=safeJson(row.usage);
    const input=Number(usage.input_tokens??usage.inputTokens??0),output=Number(usage.output_tokens??usage.outputTokens??0),total=Number(usage.total_tokens??usage.totalTokens??0);
    if([input,output,total].every(Number.isFinite)&&[input,output,total].some(value=>value>0)){inputTokens+=input;outputTokens+=output;totalTokens+=total;knownUsage++;}
  }
  const history=rows.map(row=>{const usage=row.usage?safeJson(row.usage):{};
    const input=Number(usage.input_tokens??usage.inputTokens??0),output=Number(usage.output_tokens??usage.outputTokens??0),total=Number(usage.total_tokens??usage.totalTokens??0);
    return {id:row.id,product:products.get(row.productId)??"Removed product",model:row.model,status:row.status,
      error:row.status==="failed"?sanitizeError(row.errorMessage):"",cacheHits:row.cacheHits,inputTokens:input,outputTokens:output,totalTokens:total,createdAt:row.createdAt};
  });
  const success=Number((db.prepare("SELECT count(*) AS count FROM TryOnResult WHERE date(createdAt) BETWEEN ? AND ? AND status='success'").get(range.from,range.to) as {count:number}).count);
  const failed=Number((db.prepare("SELECT count(*) AS count FROM TryOnResult WHERE date(createdAt) BETWEEN ? AND ? AND status='failed'").get(range.from,range.to) as {count:number}).count);
  const limitRow=exists(db,"StoreSiteSetting")?db.prepare("SELECT value FROM StoreSiteSetting WHERE name='aiDailyLimitPerCustomer'").get() as {value:string}|undefined:undefined;
  const attemptsToday=Number((db.prepare("SELECT count(*) AS count FROM TryOnResult WHERE date(createdAt)=date('now')").get() as {count:number}).count);
  const aggregate=db.prepare(`SELECT count(*) AS total,coalesce(sum(status='running'),0) AS running,coalesce(sum(cacheHits),0) AS cacheHits
    FROM TryOnResult WHERE date(createdAt) BETWEEN ? AND ?`).get(range.from,range.to) as {total:number;running:number;cacheHits:number};
  return {configuredModel:model(),total:aggregate.total,success,failed,running:aggregate.running,
    cacheHits:aggregate.cacheHits,models,usage:{inputTokens,outputTokens,totalTokens,recordsWithUsage:knownUsage},
    cost:{available:false,reason:"The stored API response does not provide a verified charge amount; no cost estimate is shown."},
    generationLimitPerCustomerPerDay:limitRow&&/^\d{1,3}$/.test(limitRow.value)?Number(limitRow.value):0,attemptsToday,history};
}
function sanitizeError(value:string|null){if(!value)return "Generation failed.";return value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"[redacted]").replace(/sk-[\w-]{8,}/gi,"[redacted]").replace(/[\r\n\t]+/g," ").slice(0,240);}

export function adminAIReport(user:StoreUser,range:ReportRange){requirePermission(user,"settings.manage");return aiReportData(storeDb(),range);}

export function adminAuditLog(user:StoreUser,filters:{query?:string;from?:string;to?:string;limit?:number}={}){
  requireAuditAdmin(user);const db=ensureAuditLog();const from=filters.from,to=filters.to;
  if((from&&!validDay(from))||(to&&!validDay(to))||(from&&to&&from>to))throw new InputError("Choose valid audit dates.");
  const query=(filters.query??"").trim().slice(0,100).toLowerCase();const limit=Math.max(1,Math.min(500,Math.trunc(filters.limit??200)));
  const entries=db.prepare(`SELECT * FROM (
      SELECT a.id,u.name AS actor,a.action,a.entityType,a.entityId,a.changes,a.createdAt FROM StoreAuditLog a JOIN StoreUser u ON u.id=a.actorId
      UNION ALL
      SELECT s.id,u.name,s.kind,'STAFF',s.subjectId,'{}',s.createdAt FROM StoreStaffActivity s JOIN StoreUser u ON u.id=s.actorId
        WHERE NOT EXISTS(SELECT 1 FROM StoreAuditLog a WHERE a.actorId=s.actorId AND a.entityId=s.subjectId AND a.createdAt=s.createdAt)
      UNION ALL
      SELECT m.id,u.name,m.kind,'INVENTORY',m.variantId,json_object('sku',v.sku,'quantity',m.quantity,'kind',m.kind),m.createdAt
        FROM StoreInventoryMovement m JOIN StoreVariant v ON v.id=m.variantId LEFT JOIN StoreUser u ON u.id=m.actorId
        WHERE m.actorId IS NOT NULL AND NOT EXISTS(SELECT 1 FROM StoreAuditLog a WHERE a.entityType='INVENTORY' AND a.entityId=m.id)
      UNION ALL
      SELECT h.id,u.name,h.kind,'ORDER',h.orderId,json_object('fromStatus',h.fromStatus,'toStatus',h.toStatus),h.createdAt FROM StoreOrderHistory h
        JOIN StoreUser u ON u.id=h.actorId WHERE u.role!='CUSTOMER'
        AND NOT EXISTS(SELECT 1 FROM StoreAuditLog a WHERE a.entityType='ORDER' AND a.entityId=h.orderId AND a.actorId=h.actorId
          AND a.createdAt=h.createdAt AND (a.action='ORDER_'||h.kind OR (h.kind='FULFILLMENT' AND a.action='FULFILLMENT_UPDATED')
            OR (h.kind='PAYMENT' AND a.action='PAYMENT_VERIFIED') OR (h.kind='ORDER_STATUS' AND a.action='ORDER_CANCELLED')
            OR (h.kind='ORDER_CREATED' AND a.action='ORDER_PLACED')))
      UNION ALL
      SELECT e.id,u.name,e.kind,'SHIPMENT',e.orderId,'{}',e.createdAt FROM StoreShipmentEvent e JOIN StoreUser u ON u.id=e.actorId
    ) WHERE (?='' OR store_search_score(?,coalesce(actor,'')||' '||action||' '||entityType,coalesce(entityId,'')||' '||coalesce(changes,''))>=0)
      AND (?='' OR date(createdAt)>=?) AND (?='' OR date(createdAt)<=?) ORDER BY createdAt DESC LIMIT ?`)
    .all(query,query,from??"",from??"",to??"",to??"",limit) as ActivityRow[];
  return entries.map(row=>({...row,changes:safeJson(row.changes)}));
}

export function csvText(rows:Record<string,unknown>[],columns:string[]){
  const quote=(value:unknown)=>{let text=value!==null&&typeof value==="object"?JSON.stringify(value):String(value??"");if(typeof value==="string"&&/^[=+@\-]/.test(text))text="'"+text;return `"${text.replaceAll('"','""')}"`;};
  return [columns.map(quote).join(","),...rows.map(row=>columns.map(key=>quote(row[key])).join(","))].join("\r\n");
}

export function reportCsvRows(user:StoreUser,range:ReportRange,kind:string){
  const reports=adminReports(user,range);
  if(kind==="sales")return reports.sales as unknown as Record<string,unknown>[];
  if(kind==="products")return reports.salesByProduct as unknown as Record<string,unknown>[];
  if(kind==="orders")return reports.ordersByStatus as unknown as Record<string,unknown>[];
  if(kind==="inventory")return reports.movements as unknown as Record<string,unknown>[];
  if(kind==="customers")return reports.newCustomers as unknown as Record<string,unknown>[];
  if(kind==="ai")return reports.ai.history.map(({id,product,model,status,error,cacheHits,inputTokens,outputTokens,totalTokens,createdAt})=>
    ({id,product,model,status,error,cacheHits,inputTokens,outputTokens,totalTokens,createdAt}));
  throw new InputError("Choose a report to export.");
}
