import { endpoint, InputError } from "@/lib/http";
import { requirePermission, requireUser, storeDb, verifyBankTransfer } from "@/lib/store";

export const runtime = "nodejs";
export const POST = endpoint(async (_request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await context!.params;
  verifyBankTransfer(user, id);
  return Response.json({ ok: true, paymentStatus: "PAID" });
});

export const GET = endpoint(async (_request, context?: { params: Promise<{ id: string }> }) => {
  requirePermission(await requireUser(), "payments.verify");
  const { id } = await context!.params;
  const item = storeDb().prepare("SELECT proof FROM StoreOrderDelivery WHERE orderId=?").get(id) as { proof: Buffer | null } | undefined;
  if (!item?.proof) throw new InputError("Transfer proof not found.", 404);
  return new Response(new Uint8Array(item.proof), { headers: {
    "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
});
