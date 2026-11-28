import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { endpoint, InputError, json } from "@/lib/http";
import { authenticateCustomer, clearGuestCartCookie, enforceLoginRateLimit, guestCartCookieName,
  mergeGuestCartIntoUser, newSession, sessionCookie, customerOnboardingComplete } from "@/lib/store";
import { isValidEmail } from "@/lib/phone-validation";

export const runtime = "nodejs";
export const POST = endpoint(async request => {
  const body = await json(request);
  if (typeof body.email !== "string" || typeof body.password !== "string") throw new InputError("Enter your email and password.");
  if (!isValidEmail(body.email)) throw new InputError("Email or password is incorrect.", 401);
  const forwarded = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const bucket = createHash("sha256").update(forwarded).digest("hex");
  enforceLoginRateLimit(bucket);
  const user = await authenticateCustomer(body.email, body.password);
  enforceLoginRateLimit(bucket, true);
  const jar = await cookies();
  jar.set(sessionCookie(newSession(user.id)));
  const guestToken = jar.get(guestCartCookieName)?.value;
  if (guestToken && mergeGuestCartIntoUser(user.id, guestToken).remainingCount === 0) jar.set(clearGuestCartCookie());
  const destination = user.role === "SUPER_ADMIN" || user.role === "ADMIN" ? "/admin"
    : user.role === "CUSTOMER" ? "/account" : "/staff";
  const onboardingRequired = user.role === "CUSTOMER" && !customerOnboardingComplete(user.id);
  return Response.json({ user, destination, onboardingRequired }, { headers: { "Cache-Control": "no-store" } });
});
