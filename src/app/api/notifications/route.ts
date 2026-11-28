import { endpoint, json, InputError } from "@/lib/http";
import { markNotification, notificationList } from "@/lib/notifications";
import { requireUser } from "@/lib/store";
export const runtime="nodejs";
export const GET=endpoint(async()=>Response.json(notificationList(await requireUser()),{headers:{"Cache-Control":"no-store"}}));
export const PATCH=endpoint(async request=>{const user=await requireUser();const body=await json(request);
  if(body.action==="all")return Response.json(markNotification(user,"all"));
  if(typeof body.id!=="string"||body.id.length>80)throw new InputError("Choose a notification.");
  return Response.json(markNotification(user,body.id));});
