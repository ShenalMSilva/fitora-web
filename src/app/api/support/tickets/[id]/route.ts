import { endpoint,json } from "@/lib/http";
import { updateSupportTicket } from "@/lib/support";
import { requireUser } from "@/lib/store";
export const runtime="nodejs";
export const PATCH=endpoint(async(request:Request,context?:{params:Promise<{id:string}>})=>{
  const {id}=await context!.params;return Response.json(updateSupportTicket(await requireUser(),id,await json(request)),{headers:{"Cache-Control":"no-store"}});
});
