import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { endpoint,file,form,InputError } from "@/lib/http";
import { removeMedia,saveMedia } from "@/lib/media";
import { requirePermission,requireUser,storeDb } from "@/lib/store";
export const runtime="nodejs";
export const POST=endpoint(async request=>{const user=await requireUser();requirePermission(user,"settings.manage");const data=await form(request,8*1024*1024);const bytes=await file(data,"image",8*1024*1024);
  let normalized:Buffer;try{normalized=await sharp(bytes,{limitInputPixels:25_000_000}).rotate().resize({width:2000,height:1400,fit:"inside",withoutEnlargement:true}).webp({quality:88}).toBuffer();}
  catch{throw new InputError("Choose a valid JPG, PNG or WebP image.");}
  const storageName=await saveMedia(normalized,"webp");const id=randomUUID();
  try{storeDb().prepare("INSERT INTO StoreContentMedia(id,storageName) VALUES (?,?)").run(id,storageName);}
  catch(error){await removeMedia([storageName]);throw error;}
  return Response.json({path:`/api/content-media/${id}`},{status:201});
});
