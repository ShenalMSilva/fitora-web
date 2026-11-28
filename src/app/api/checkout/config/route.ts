import { endpoint } from "@/lib/http";
import { checkoutRates, deliveryProfile, listAddresses, requireUser } from "@/lib/store";

export const GET = endpoint(async () => {
  const user = await requireUser();
  return Response.json({
    delivery: deliveryProfile(user.id),
    addresses: listAddresses(user.id),
    rates: checkoutRates(),
    signedIn: true,
    bankInstructions: process.env.FITORA_BANK_TRANSFER_INSTRUCTIONS,
  }, { headers: { "Cache-Control": "no-store" } });
});
