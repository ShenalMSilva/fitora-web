import { readMedia } from "@/lib/media";
import { endpoint, InputError } from "@/lib/http";
import { storeDb } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async (_request, context?: { params: Promise<{ id: string }> }) => {
  const { id } = await context!.params;
  const image = storeDb().prepare("SELECT storageName FROM StoreProductImage WHERE id=?").get(id) as { storageName: string } | undefined;
  if (!image?.storageName) throw new InputError("Image not found.", 404);
  try { return new Response(new Uint8Array(await readMedia(image.storageName)), { headers: { "Content-Type": "image/webp", "Cache-Control": "public,max-age=86400", "X-Content-Type-Options": "nosniff" } }); }
  catch { throw new InputError("Image not found.", 404); }
});
