import { NextResponse } from "next/server";
import { endpoint, InputError, json } from "@/lib/http";
import { changePassword, enforceLoginRateLimit, requireUser, sessionCookie } from "@/lib/store";

export const POST = endpoint(async request => {
  const user = await requireUser();
  const { current, next } = await json(request);
  if (typeof current !== "string" || typeof next !== "string") throw new InputError("Enter both passwords.");
  const bucket = "password:" + user.id;
  enforceLoginRateLimit(bucket);
  const token = await changePassword(user, current, next);
  enforceLoginRateLimit(bucket, true);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(sessionCookie(token));
  return response;
});
