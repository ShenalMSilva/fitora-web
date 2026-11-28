import { endpoint, InputError, json } from "@/lib/http";
import { preparePrivateBase, useOriginalAsPrivateBase } from "@/lib/private-base";
import { requireFittingOwner, withUserFittingProfile } from "@/lib/store";

export const runtime = "nodejs";
export const POST = endpoint(async request => {
  const user = await requireFittingOwner();
  return withUserFittingProfile(user, async () => {
  const { confirmed, photoVersion, source = "generated" } = await json(request);
  if (confirmed !== true || typeof photoVersion !== "number" || (source !== "generated" && source !== "original")) {
    throw new InputError("Confirm preparation for your current photo.");
  }
  const result = await (source === "original" ? useOriginalAsPrivateBase(photoVersion) : preparePrivateBase(photoVersion));
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  });
});
