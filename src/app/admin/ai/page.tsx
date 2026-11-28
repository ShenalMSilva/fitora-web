import Link from "next/link";
import { redirect } from "next/navigation";
import { AIManagement } from "@/components/ai-management";
import { adminAIReport,reportRange } from "@/lib/admin-reporting";
import { can,currentUser } from "@/lib/store";
export const dynamic="force-dynamic";
type Params=Promise<{from?:string;to?:string}>;
export default async function AIPage({searchParams}:{searchParams:Params}){const user=await currentUser();if(!user)redirect("/login");if(!can(user,"settings.manage"))redirect(user.role==="CUSTOMER"?"/account":"/staff");
 const params=await searchParams;let range;try{range=reportRange(params.from,params.to);}catch{range=reportRange();}const report=adminAIReport(user,range);
 return <main className="shell content-page analytics-page"><div className="analytics-top"><div><span className="eyebrow">FITORA AI</span><h1>Try-on administration</h1><p className="muted">Generation metadata only. Private fitting images and API secrets are never shown.</p></div><Link className="secondary" href="/admin">Back to dashboard</Link></div><form className="report-filters" method="get"><label>From<input type="date" name="from" defaultValue={range.from}/></label><label>To<input type="date" name="to" defaultValue={range.to}/></label><button className="primary">Apply filters</button></form><AIManagement initial={report} canManage={can(user,"settings.manage")} range={range}/></main>;
}
