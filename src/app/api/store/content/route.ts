import { endpoint } from "@/lib/http";
import { publicSiteContent } from "@/lib/site-content";
export const runtime="nodejs";
export const GET=endpoint(()=>Response.json(publicSiteContent(),{headers:{"Cache-Control":"no-store"}}));
