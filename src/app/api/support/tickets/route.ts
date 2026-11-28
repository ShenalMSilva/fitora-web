import { endpoint,json } from "@/lib/http";
import { createSupportTicket,supportTickets } from "@/lib/support";
import { requireUser } from "@/lib/store";
export const runtime="nodejs";
export const GET=endpoint(async()=>Response.json(supportTickets(await requireUser()),{headers:{"Cache-Control":"no-store"}}));
export const POST=endpoint(async request=>{const id=createSupportTicket(await requireUser(),await json(request));return Response.json({id},{status:201});});
