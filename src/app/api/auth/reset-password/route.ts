import { endpoint, InputError, json } from "@/lib/http";
import { enforceLoginRateLimit, resetPassword } from "@/lib/store";
export const POST = endpoint(async request => {
  const { token, password } = await json(request);
  if (typeof token !== "string" || typeof password !== "string") throw new InputError("Enter a reset token and password.");
  enforceLoginRateLimit("reset-submit");
  await resetPassword(token, password);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
