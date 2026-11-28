import { endpoint,json,InputError } from "@/lib/http";
import { moderateReview,reviewQueue } from "@/lib/reviews";
import { requireUser } from "@/lib/store";
export const runtime="nodejs";
export const GET=endpoint(async()=>Response.json({reviews:reviewQueue(await requireUser())},{headers:{"Cache-Control":"no-store"}}));
export const PATCH=endpoint(async request=>{const user=await requireUser();const body=await json(request);
  if(typeof body.id!=="string")throw new InputError("Choose a review.");
  return Response.json(moderateReview(user,body.id,body));});
