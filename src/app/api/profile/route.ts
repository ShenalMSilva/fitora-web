import { db, profileView } from "@/lib/db";
import { endpoint, InputError, json } from "@/lib/http";
import { requireFittingOwner, withUserFittingProfile } from "@/lib/store";
export const runtime = "nodejs";
export const GET = endpoint(async () => { const user = await requireFittingOwner(); return withUserFittingProfile(user, () => Response.json(profileView(), { headers: { "Cache-Control": "no-store" } })); });
export const PATCH = endpoint(async request => {
  const user = await requireFittingOwner();
  return withUserFittingProfile(user, async () => {
  const body = await json(request);
  const existing = profileView();
  function measurement(name: "heightCm" | "chestCm" | "waistCm" | "shoulderCm" | "hipCm" | "inseamCm", min: number, max: number) {
    const value = name in body ? body[name] : existing[name] ?? null;
    if (value === null) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
      throw new InputError(`Use measurements between ${min} and ${max} cm.`);
    }
    return value;
  }
  db().prepare(`UPDATE UserProfile SET heightCm=?,chestCm=?,waistCm=?,shoulderCm=?,hipCm=?,inseamCm=?,updatedAt=CURRENT_TIMESTAMP WHERE id=(SELECT id FROM UserProfile WHERE ownerUserId=?)`)
    .run(measurement("heightCm", 80, 250), measurement("chestCm", 0.1, 350), measurement("waistCm", 0.1, 350),
      measurement("shoulderCm", 20, 100), measurement("hipCm", 30, 300), measurement("inseamCm", 30, 150), user.id);
  return Response.json(profileView());
  });
});
