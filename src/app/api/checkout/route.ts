import sharp from "sharp";
import { endpoint, form, InputError, json } from "@/lib/http";
import { placeOrder, requireUser } from "@/lib/store";

export const runtime = "nodejs";
const proofLimit = 2 * 1024 * 1024;

export const POST = endpoint(async request => {
  const user = await requireUser();
  const body = request.headers.get("content-type")?.startsWith("multipart/form-data")
    ? Object.fromEntries(await form(request, proofLimit)) : await json(request);
  const { customerName, phone, addressLine1, city, paymentMethod, idempotencyKey, notes, addressId, district, shippingMethod, simulation, couponCode } = body;
  if (typeof customerName !== "string" || typeof phone !== "string" || typeof addressLine1 !== "string" ||
      typeof city !== "string" || !["COD", "BANK_TRANSFER", "SIMULATED"].includes(String(paymentMethod)) ||
      typeof idempotencyKey !== "string" || (notes !== undefined && typeof notes !== "string") ||
      (district !== undefined && typeof district !== "string") ||
      (addressId !== undefined && typeof addressId !== "string") ||
      (shippingMethod !== undefined && shippingMethod !== "STANDARD" && shippingMethod !== "EXPRESS") ||
      (couponCode !== undefined && typeof couponCode !== "string")) {
    throw new InputError("Check your delivery and payment details.");
  }
  let proof: Buffer | undefined;
  if (body.proof !== undefined) {
    if (!(body.proof instanceof File)) throw new InputError("Choose an image for your transfer proof.");
    if (body.proof.size) {
      if (paymentMethod !== "BANK_TRANSFER" || body.proof.size > proofLimit) throw new InputError("Use a transfer proof image up to 2 MB.");
      try {
        const input = sharp(Buffer.from(await body.proof.arrayBuffer()), { limitInputPixels: 16_000_000 });
        if (!["jpeg", "png", "webp"].includes((await input.metadata()).format ?? "")) throw new Error();
        proof = await input.resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      } catch { throw new InputError("Upload a valid JPG, PNG, or WebP proof."); }
    }
  }
  const order = placeOrder(user, {
    customerName, phone, addressLine1, city, paymentMethod: paymentMethod as "COD" | "BANK_TRANSFER" | "SIMULATED",
    notes, addressId, district, shippingMethod, proof, couponCode, simulation: simulation === "success" || simulation === "failure" ? simulation : undefined,
  }, idempotencyKey);
  return Response.json({ order }, { status: 201, headers: { "Cache-Control": "no-store" } });
});
