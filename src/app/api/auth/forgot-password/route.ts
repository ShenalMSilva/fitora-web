import { createHash } from "node:crypto";
import { endpoint, InputError, json } from "@/lib/http";
import { enforceLoginRateLimit, issuePasswordReset } from "@/lib/store";
import { isValidEmail } from "@/lib/phone-validation";

export const POST = endpoint(async request => {
  const { email } = await json(request);
  if (typeof email !== "string" || !isValidEmail(email)) throw new InputError("Enter a valid email address.");
  enforceLoginRateLimit("reset:" + createHash("sha256").update(email.trim().toLowerCase()).digest("hex"));
  const deliveryUrl = process.env.FITORA_RESET_DELIVERY_URL;
  const origin = process.env.FITORA_PUBLIC_ORIGIN;
  const localPreview = process.env.NODE_ENV !== "production" && process.env.FITORA_DEV_RESET_PREVIEW === "1";
  if (!localPreview && (!deliveryUrl || !origin || !process.env.FITORA_RESET_DELIVERY_SECRET)) {
    throw new InputError("Password recovery delivery is not configured. Contact the store administrator.", 503);
  }
  const token = issuePasswordReset(email);
  const resetUrl = token ? `${origin || new URL(request.url).origin}/reset-password?token=${encodeURIComponent(token)}` : undefined;
  if (token && !localPreview) {
    const response = await fetch(deliveryUrl!, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.FITORA_RESET_DELIVERY_SECRET}` },
      body: JSON.stringify({ email: email.trim(), resetUrl }), signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new InputError("Password recovery delivery is temporarily unavailable.", 503);
  }
  return Response.json({ message: "If an active account uses this email, a reset link will be sent.", ...(localPreview ? { resetUrl } : {}) },
    { headers: { "Cache-Control": "no-store" } });
});
