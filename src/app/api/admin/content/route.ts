import { endpoint, InputError, json } from "@/lib/http";
import { adminContent, saveContentItem, saveContentPage, saveProductPlacement, saveShippingRates, saveSiteSettings } from "@/lib/site-content";
import { requireUser } from "@/lib/store";

export const runtime="nodejs";
export const GET=endpoint(async()=>Response.json(adminContent(await requireUser()),{headers:{"Cache-Control":"no-store"}}));
export const PATCH=endpoint(async request=>{const user=await requireUser();const body=await json(request);
  if(body.kind==="settings")return Response.json({settings:saveSiteSettings(user,body.values as Record<string,unknown>)});
  if(body.kind==="item")return Response.json({item:saveContentItem(user,body.values as Record<string,unknown>)});
  if(body.kind==="page")return Response.json({page:saveContentPage(user,body.values as Record<string,unknown>)});
  if(body.kind==="product")return Response.json(saveProductPlacement(user,body.values as Record<string,unknown>));
  if(body.kind==="shipping")return Response.json({rates:saveShippingRates(user,body.values)});
  throw new InputError("Choose a store content action.");
});
