import sharp from "sharp";
import { endpoint, form, InputError } from "@/lib/http";
import { customerReturns, requestReturn } from "@/lib/returns";
import { requireUser } from "@/lib/store";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
export const GET = endpoint(async (_request, context?: {params:Promise<{id:string}>}) =>
  Response.json(customerReturns(await requireUser(),(await context!.params).id),{ headers }));
export const POST = endpoint(async (request, context?: {params:Promise<{id:string}>}) => {
  const user = await requireUser();
  const { id } = await context!.params;
  const body = Object.fromEntries(await form(request,2*1024*1024));
  let evidence: Buffer | undefined;
  if (body.evidence instanceof File && body.evidence.size) {
    if (body.evidence.size > 2097152) throw new InputError("Evidence must be at most 2 MB.",413);
    try {
      const image = sharp(Buffer.from(await body.evidence.arrayBuffer()),{ limitInputPixels:16_000_000 });
      if (!["jpeg","png","webp"].includes((await image.metadata()).format ?? "")) throw new Error();
      evidence = await image.resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).jpeg().toBuffer();
      if (evidence.length > 2097152) throw new Error();
    } catch { throw new InputError("Upload a valid JPG, PNG or WebP image up to 2 MB."); }
  }
  requestReturn(user,id,{...body,quantity:typeof body.quantity === "string" ? Number(body.quantity) : null},evidence);
  return Response.json(customerReturns(user,id),{status:201,headers});
});
