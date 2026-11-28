import { endpoint, InputError, json } from "@/lib/http";
import { generatePrivateTryOn } from "@/lib/tryon";
import { productsForShop, requireFittingOwner, withUserFittingProfile } from "@/lib/store";
export const runtime = "nodejs";
export const POST = endpoint(async request => {
  const user = await requireFittingOwner();
  const { productId, regenerate = false, confirmed, size } = await json(request);
  if (typeof productId !== "string" || typeof regenerate !== "boolean" || confirmed !== true) {
    throw new InputError("Select a garment and confirm generation.");
  }
  const item = productsForShop().find(item => item.id === productId && item.tryOn);
  if (!item) throw new InputError("Choose an eligible catalogue product.", 404);
  if (size !== undefined && (typeof size !== "string" || !item.variants.some(variant => variant.size === size))) {
    throw new InputError("Choose a size for this product.");
  }
  const encoder = new TextEncoder();
  let disconnected = false;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (value: object) => {
        if (!disconnected) controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      };
      try {
        const result = await withUserFittingProfile(user, () => generatePrivateTryOn(productId, regenerate, stage => send({ stage }), undefined, undefined, undefined, size));
        send({ result });
      } catch (error) {
        if (!(error instanceof InputError)) console.error("FITORA preview failed", error);
        send({ error: error instanceof InputError ? error.message : "The preview could not be processed.",
          status: error instanceof InputError ? error.status : 500 });
      } finally {
        if (!disconnected) controller.close();
      }
    },
    cancel() { disconnected = true; },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
});
