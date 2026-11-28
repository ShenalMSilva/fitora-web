import { endpoint,json,InputError } from "@/lib/http";
import { productReviewData,saveReview } from "@/lib/reviews";
import { currentUser,requireUser } from "@/lib/store";
export const runtime="nodejs";
export const GET=endpoint(async(_request:Request,context?:{params:Promise<{id:string}>})=>{const {id}=await context!.params;return Response.json(productReviewData(id,await currentUser()??undefined),{headers:{"Cache-Control":"no-store"}});});
export const POST=endpoint(async(request:Request,context?:{params:Promise<{id:string}>})=>{
  const {id}=await context!.params;const user=await requireUser();const body=await json(request);
  if(typeof body.productId==="string"&&body.productId!==id)throw new InputError("Product does not match the review.");
  const saved=saveReview(user,body);return Response.json({id:saved,data:productReviewData(id,user)},{status:201,headers:{"Cache-Control":"no-store"}});
});
