import { endpoint,json,InputError } from "@/lib/http";
import { adminAIReport,adminAuditLog,adminDashboard,adminReports,csvText,reportCsvRows,reportRange } from "@/lib/admin-reporting";
import { saveSiteSettings } from "@/lib/site-content";
import { requirePermission,requireUser } from "@/lib/store";
export const runtime="nodejs";
export const GET=endpoint(async request=>{
  const user=await requireUser();const params=new URL(request.url).searchParams;const view=params.get("view")||"dashboard";
  if(view==="audit"){
    const entries=adminAuditLog(user,{query:params.get("q")??"",from:params.get("from")??undefined,to:params.get("to")??undefined});
    if(params.get("format")==="csv")return new Response(csvText(entries as unknown as Record<string,unknown>[],["actor","action","entityType","entityId","changes","createdAt"]),
      {headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=\"fitora-audit-log.csv\"","Cache-Control":"no-store"}});
    return Response.json({entries},{headers:{"Cache-Control":"no-store"}});
  }
  const range=reportRange(params.get("from")??undefined,params.get("to")??undefined);
  if(params.get("format")==="csv"){
    const kind=params.get("report")||"sales";const rows=reportCsvRows(user,range,kind);
    const columns=rows.length?Object.keys(rows[0]):kind==="ai"?["id","product","model","status","error","cacheHits","inputTokens","outputTokens","totalTokens","createdAt"]:[];
    return new Response(csvText(rows,columns),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="fitora-${kind}-${range.from}-to-${range.to}.csv"`,"Cache-Control":"no-store"}});
  }
  if(view==="reports")return Response.json(adminReports(user,range,(params.get("group")==="week"||params.get("group")==="month")?params.get("group") as "week"|"month":"day"),{headers:{"Cache-Control":"no-store"}});
  if(view==="ai"){requirePermission(user,"settings.manage");return Response.json({report:adminAIReport(user,range)},{headers:{"Cache-Control":"no-store"}});}
  if(view==="dashboard")return Response.json(adminDashboard(user),{headers:{"Cache-Control":"no-store"}});
  throw new InputError("Choose an analytics view.");
});
export const PATCH=endpoint(async request=>{
  const user=await requireUser();requirePermission(user,"settings.manage");const body=await json(request);
  if(!Number.isInteger(body.aiDailyLimitPerCustomer)||typeof body.aiDailyLimitPerCustomer!=="number")throw new InputError("Choose a daily limit from 0 to 100.");
  return Response.json({settings:saveSiteSettings(user,{aiDailyLimitPerCustomer:String(body.aiDailyLimitPerCustomer)})});
});
