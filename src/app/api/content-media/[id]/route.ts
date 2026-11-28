import { readMedia } from "@/lib/media";
import { endpoint,InputError } from "@/lib/http";
import { currentUser,can,storeDb } from "@/lib/store";
export const runtime="nodejs";
export const GET=endpoint(async(_request:Request,context?:{params:Promise<{id:string}>})=>{const {id}=await context!.params;if(!/^[a-f0-9-]{36}$/.test(id))throw new InputError("Image not found.",404);const db=storeDb();
  const media=db.prepare("SELECT storageName FROM StoreContentMedia WHERE id=?").get(id) as {storageName:string}|undefined;if(!media)throw new InputError("Image not found.",404);
  const path=`/api/content-media/${id}`;const publicUse=Boolean(db.prepare("SELECT 1 FROM StoreContentItem WHERE imagePath=? AND status='PUBLISHED' UNION SELECT 1 FROM StoreSiteSetting WHERE name='logoPath' AND value=?").get(path,path));
  const user=publicUse?null:await currentUser();if(!publicUse&&(!user||!can(user,"settings.manage")))throw new InputError("Image not found.",404);
  try{return new Response(new Uint8Array(await readMedia(media.storageName)),{headers:{"Content-Type":"image/webp","Cache-Control":publicUse?"public,max-age=86400":"private,no-store","X-Content-Type-Options":"nosniff"}});}
  catch{throw new InputError("Image not found.",404);}
});
