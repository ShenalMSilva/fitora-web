import { endpoint, InputError, json } from "@/lib/http";
import { deleteAddress, requireUser, updateAddress } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };

export const PATCH = endpoint(async (request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const id = (await context!.params).id;
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new InputError("Address not found.", 404);
  const body = await json(request);
  return Response.json({ address: updateAddress(user.id, id, body) }, { headers });
});

export const DELETE = endpoint(async (_request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const id = (await context!.params).id;
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new InputError("Address not found.", 404);
  return Response.json({ addresses: deleteAddress(user.id, id) }, { headers });
});
