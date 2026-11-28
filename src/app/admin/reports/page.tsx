import { AdminTablePages } from "@/components/admin-table-pages";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminReports,reportRange } from "@/lib/admin-reporting";
import { can,currentUser } from "@/lib/store";
import styles from "@/components/fulfillment-panel.module.css";

export const dynamic="force-dynamic";
type Params=Promise<{from?:string;to?:string;group?:string}>;
const lkr=(value:number)=>new Intl.NumberFormat("en-LK",{style:"currency",currency:"LKR",maximumFractionDigits:0}).format(value);
export default async function ReportsPage({searchParams}:{searchParams:Params}){
 const user=await currentUser();if(!user)redirect("/login");if(!can(user,"reports.read"))redirect(user.role==="CUSTOMER"?"/account":"/staff");
 const query=await searchParams;let range;try{range=reportRange(query.from,query.to);}catch{range=reportRange();}
 const group=query.group==="week"||query.group==="month"?query.group:"day";const data=adminReports(user,range,group);
 const sales = data.sales as {period:string;grossSales:number;orders:number}[];
 const peak=Math.max(1,...sales.map(row=>row.grossSales));
 const totals = sales.reduce((sum, row) => ({ sales: sum.sales + row.grossSales, orders: sum.orders + row.orders }), { sales: 0, orders: 0 });
 const csv=(report:string)=>`/api/admin/analytics?view=reports&format=csv&report=${report}&from=${range.from}&to=${range.to}`;
 return <main className="shell content-page analytics-page"><div className="analytics-top"><div><span className="eyebrow">FITORA REPORTS</span><h1>Sales & operations</h1><p className="muted">Reports use order, product, customer and inventory records from SQLite.</p></div><Link className="secondary" href="/admin">Back to dashboard</Link></div>
  <form className="report-filters" method="get"><label>From<input type="date" name="from" defaultValue={range.from}/></label><label>To<input type="date" name="to" defaultValue={range.to}/></label>
   <label>Sales grouping<select name="group" defaultValue={group}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select></label><button className="primary">Apply filters</button></form>
  <section className={styles.reportSummary} aria-label="Report summary">
    <article><span>Paid sales</span><strong>{lkr(totals.sales)}</strong></article>
    <article><span>Paid orders</span><strong>{totals.orders}</strong></article>
    <article><span>Average paid order</span><strong>{totals.orders ? lkr(totals.sales / totals.orders) : "—"}</strong></article>
  </section>
  <section className="analytics-section analytics-sales-trend"><div className="analytics-heading"><div><h2>Paid sales by {group}</h2><p className="muted">Paid orders only · Cancelled and unpaid orders excluded</p></div><a className="secondary" href={csv("sales")}>Download CSV</a></div>
   {data.sales.length?<div className="report-bars">{data.sales.map(row=>{const item=row as {period:string;grossSales:number;orders:number};return <div key={item.period} className="report-bar-row"><span>{item.period}</span><div className="report-bar-track"><div className="report-bar" style={{width:`${item.grossSales/peak*100}%`}}/></div><strong>{lkr(item.grossSales)}</strong><small>{item.orders} orders</small></div>})}</div>:<p className="empty-state">No paid orders in this date range.</p>}</section>
  <section className="analytics-grid"><article className="analytics-section"><div className="analytics-heading"><h2>Sales by product</h2><a href={csv("products")}>CSV</a></div><ReportTable headings={["Product","Units","Gross sales"]} rows={data.salesByProduct.map(row=>{const p=row as {product:string;units:number;grossSales:number};return [p.product,String(p.units),lkr(p.grossSales)]})}/></article>
   <article className="analytics-section"><h2>Orders by status</h2><ReportTable headings={["Order","Payment","Fulfillment","Count"]} rows={data.ordersByStatus.map(row=>{const o=row as {orderStatus:string;paymentStatus:string;fulfillmentStatus:string;count:number};return [o.orderStatus,o.paymentStatus,o.fulfillmentStatus,String(o.count)]})}/></article>
   <article className="analytics-section"><h2>Inventory snapshot</h2><dl className="analytics-dl">{Object.entries(data.inventory as Record<string,number>).map(([key,value])=><div key={key}><dt>{key.replace(/[A-Z]/g,l=>" "+l).toLowerCase()}</dt><dd>{value}</dd></div>)}</dl><div className="analytics-heading"><h3>Stock movements</h3><a href={csv("inventory")}>CSV</a></div><ReportTable headings={["Date","SKU","Movement","Qty","Staff"]} rows={data.movements.map(row=>{const m=row as {createdAt:string;sku:string;kind:string;quantity:number;actor:string|null};return [m.createdAt,m.sku,m.kind,String(m.quantity),m.actor||"System"]})}/></article>
   <article className="analytics-section"><div className="analytics-heading"><h2>New customers</h2><a href={csv("customers")}>CSV</a></div><ReportTable headings={["Date","Accounts"]} rows={data.newCustomers.map(row=>{const c=row as {period:string;count:number};return [c.period,String(c.count)]})}/><h3>Popular categories</h3><ReportTable headings={["Category","Units sold"]} rows={data.popularCategories.map(row=>{const c=row as {category:string;units:number};return [c.category,String(c.units)]})}/></article>
  </section>
  <section className="analytics-section"><div className="analytics-heading"><h2>Best sellers</h2><Link href="/admin/ai">AI usage report</Link></div><ReportTable headings={["Product","Units sold","Gross sales"]} rows={data.bestSelling.map(row=>{const p=row as {product:string;units:number;grossSales:number};return [p.product,String(p.units),lkr(p.grossSales)]})}/></section>
 </main>;
}
function ReportTable({ headings, rows }: { headings: string[]; rows: string[][] }) {
  return <AdminTablePages key={JSON.stringify(rows[0] ?? [])} headings={headings} empty="No records for this period."
    rows={rows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>)} />;
}
