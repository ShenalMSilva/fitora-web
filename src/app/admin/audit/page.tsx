import { AdminTablePages } from "@/components/admin-table-pages";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminAuditLog } from "@/lib/admin-reporting";
import { can,currentUser } from "@/lib/store";
export const dynamic="force-dynamic";
type Params=Promise<{q?:string;from?:string;to?:string}>;
export default async function AuditPage({searchParams}:{searchParams:Params}){
 const user=await currentUser();if(!user)redirect("/login");if(!["ADMIN","SUPER_ADMIN"].includes(user.role)||!can(user,"reports.read"))redirect(user.role==="CUSTOMER"?"/account":"/staff");
 const params=await searchParams;let entries;try{entries=adminAuditLog(user,{query:params.q,from:params.from,to:params.to,limit:500});}catch{entries=adminAuditLog(user,{limit:500});}
 const query=new URLSearchParams({view:"audit",format:"csv",...(params.q?{q:params.q}:{}),...(params.from?{from:params.from}:{}),...(params.to?{to:params.to}:{})});
 return <main className="shell content-page analytics-page"><div className="analytics-top"><div><span className="eyebrow">FITORA ADMIN</span><h1>Audit history</h1><p className="muted">Administrative changes and legacy staff, order, shipment and inventory events. Customer photos and payment proof are never included.</p></div><Link className="secondary" href="/admin">Back to dashboard</Link></div>
  <form className="report-filters audit-filters" method="get"><label>Search actor, action or entity<input name="q" maxLength={100} defaultValue={params.q??""}/></label><label>From<input name="from" type="date" defaultValue={params.from}/></label><label>To<input name="to" type="date" defaultValue={params.to}/></label><button className="primary">Apply filters</button>{(params.q||params.from||params.to)&&<Link className="secondary" href="/admin/audit">Clear filters</Link>}<a className="secondary" href={`/api/admin/analytics?${query}`}>Download CSV</a></form>
  <section className="analytics-section"><div className="analytics-heading"><h2>Activity ({entries.length}{entries.length===500?"+":""})</h2></div><AdminTablePages key={query.toString()} headings={["Timestamp","Actor","Action","Entity","Reference","Changes"]} empty="No activity matched those filters." rows={entries.map((entry,index)=><tr key={`${entry.id}-${index}`}><td>{entry.createdAt}</td><td>{entry.actor||"System"}</td><td>{entry.action.replaceAll("_", " ")}</td><td>{entry.entityType.replaceAll("_", " ")}</td><td>{entry.entityId}</td><td><code>{Object.entries(entry.changes).map(([key,value])=>`${key}: ${String(value)}`).join(" · ")||"—"}</code></td></tr>)} /></section>
 </main>;
}
