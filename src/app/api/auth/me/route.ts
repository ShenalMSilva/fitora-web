import { endpoint } from "@/lib/http";
import { currentUser, isFittingOwner } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  const user = await currentUser();
  return Response.json({ user, canUseFittingProfile: await isFittingOwner(user) }, { headers: { "Cache-Control": "no-store" } });
});
