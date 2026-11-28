import { NextResponse } from "next/server";
import { endpoint, InputError, json } from "@/lib/http";
import { clearSessionCookie, deactivateAccount, requireUser } from "@/lib/store";

export const POST = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  if (typeof body.password !== "string") throw new InputError("Enter your current password.");
  await deactivateAccount(user, body.password);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(clearSessionCookie());
  return response;
});
