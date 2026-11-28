import { profile } from "@/lib/db";
import { endpoint, form, file } from "@/lib/http";
import { PHOTO_LIMIT } from "@/lib/images";
import { showMedia } from "@/lib/media";
import { updatePhoto } from "@/lib/profile-service";
import { requireFittingOwner, withUserFittingProfile } from "@/lib/store";
export const runtime = "nodejs";
export const GET = endpoint(async request => {
  const user = await requireFittingOwner();
  return withUserFittingProfile(user, () => {
    const p = profile();
    const v = new URL(request.url).searchParams.get("v");
    return showMedia(v === null || v === String(p.photoVersion) ? p.normalizedPhotoPath : null);
  });
});
export const POST = endpoint(async request => { const user = await requireFittingOwner(); return withUserFittingProfile(user, async () => Response.json(
  await updatePhoto(await file(await form(request, PHOTO_LIMIT), "photo", PHOTO_LIMIT), false))); });
export const DELETE = endpoint(async () => { const user = await requireFittingOwner(); return withUserFittingProfile(user, async () => Response.json(await updatePhoto())); });
