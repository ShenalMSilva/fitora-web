import { cookies } from "next/headers";
import { endpoint, InputError, json } from "@/lib/http";
import { clearGuestCartCookie, guestCartCookieName, mergeGuestCartIntoUser, newSession, registerCustomer, sessionCookie } from "@/lib/store";

export const runtime = "nodejs";
export const POST = endpoint(async request => {
  const body = await json(request);
  if (typeof body.name !== "string" || typeof body.email !== "string" || typeof body.password !== "string") {
    throw new InputError("Enter your name, email and password.");
  }
  const user = await registerCustomer(body.name, body.email, body.password);
  const jar = await cookies();
  jar.set(sessionCookie(newSession(user.id)));
  const guestToken = jar.get(guestCartCookieName)?.value;
  if (guestToken && mergeGuestCartIntoUser(user.id, guestToken).remainingCount === 0) jar.set(clearGuestCartCookie());
  return Response.json({ user, destination: "/account/onboarding", onboardingRequired: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
});
