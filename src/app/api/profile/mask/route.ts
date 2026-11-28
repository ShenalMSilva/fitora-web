import { profile } from "@/lib/db";
import { endpoint, file, form, InputError, json } from "@/lib/http";
import { MASK_LIMIT } from "@/lib/images";
import { showMedia } from "@/lib/media";
import { approveMask, draftMask } from "@/lib/profile-service";
import { requireFittingOwner, withUserFittingProfile } from "@/lib/store";
export const runtime = "nodejs";
export const GET = endpoint(async request => {
  const user = await requireFittingOwner();
  return withUserFittingProfile(user, () => {
    const p = profile();
    const params = new URL(request.url).searchParams;
    if (params.get("p") !== String(p.photoVersion)) return showMedia(null);
    return showMedia(params.has("draft")
      ? params.get("file") === p.draftPath ? p.draftPath : null
      : params.get("v") === String(p.maskVersion) ? p.maskPath : null);
  });
});
export const POST = endpoint(async request => {
  const user = await requireFittingOwner();
  return withUserFittingProfile(user, async () => {
  const { photoVersion, mode = "face" } = await json(request);
  if (mode !== "face" && mode !== "clothing") throw new InputError("Choose a mask mode.");
  if (typeof photoVersion !== "number") throw new InputError("Reload your fitting profile first.");
  return Response.json(await draftMask(photoVersion, mode));
  });
});
export const PUT = endpoint(async request => {
  const user = await requireFittingOwner();
  return withUserFittingProfile(user, async () => {
  const fields = await form(request, MASK_LIMIT);
  const mode = fields.get("mode") ?? "clothing";
  if (mode !== "face" && mode !== "clothing") throw new InputError("Choose a mask mode.");
  return Response.json(await approveMask(Number(fields.get("photoVersion")), Number(fields.get("maskVersion")),
    await file(fields, "mask", MASK_LIMIT), mode));
  });
});
