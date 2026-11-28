import { endpoint, InputError, json } from "@/lib/http";
import { requireUser, saveCustomerOnboarding } from "@/lib/store";

export const runtime = "nodejs";

export const POST = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  const number = (key: string) => {
    const value = body[key];
    if (typeof value !== "number") throw new InputError("Complete all body measurements before continuing.");
    return value;
  };
  const list = (key: string) => {
    const value = body[key];
    if (!Array.isArray(value) || value.some(item => typeof item !== "string")) throw new InputError("Check your selected preferences.");
    return value as string[];
  };
  if (typeof body.birthday !== "string" || typeof body.gender !== "string" ||
      typeof body.tshirtFit !== "string" || typeof body.trouserFit !== "string") throw new InputError("Complete each step to create your style profile.");
  saveCustomerOnboarding(user, {
    birthday: body.birthday, gender: body.gender,
    heightCm: number("heightCm"), chestCm: number("chestCm"), waistCm: number("waistCm"),
    hipCm: number("hipCm"), shoulderCm: number("shoulderCm"), inseamCm: number("inseamCm"),
    favoriteColors: list("favoriteColors"), hobbies: list("hobbies"),
    tshirtFit: body.tshirtFit, trouserFit: body.trouserFit,
  });
  return Response.json({ saved: true }, { headers: { "Cache-Control": "no-store" } });
});
