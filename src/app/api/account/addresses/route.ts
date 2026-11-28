import { endpoint, InputError, json } from "@/lib/http";
import { createAddress, listAddresses, requireUser } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };

export const GET = endpoint(async () => {
  const user = await requireUser();
  return Response.json({ addresses: listAddresses(user.id) }, { headers });
});

export const POST = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  if (!body || typeof body !== "object") throw new InputError("Enter your address details.");
  return Response.json({ address: createAddress(user.id, body) }, { status: 201, headers });
});
