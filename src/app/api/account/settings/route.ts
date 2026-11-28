import { endpoint, InputError, json } from "@/lib/http";
import { accountDetails, deliveryProfile, requireUser, saveDeliveryProfile, storeDb, updateAccountDetails } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };

export const GET = endpoint(async () => {
  const user = await requireUser();
  return Response.json({ user: accountDetails(user.id), delivery: deliveryProfile(user.id) ?? null }, { headers });
});

export const PATCH = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  function field(key: string, label: string, min: number, max: number) {
    const value = body[key];
    if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
      throw new InputError(`Enter a valid ${label}.`);
    }
    return value.trim();
  }
  if (body.section === "profile") {
    const result = await updateAccountDetails(user, {
      name: field("name", "name", 2, 100), email: field("email", "email", 5, 254),
      phone: typeof body.phone === "string" ? body.phone : "", currentPassword: typeof body.currentPassword === "string" ? body.currentPassword : undefined,
    });
    return Response.json({ user: result, delivery: deliveryProfile(user.id) ?? null }, { headers });
  } else if (body.section === "delivery") {
    saveDeliveryProfile(user.id, {
      customerName: field("customerName", "recipient name", 2, 100), phone: field("phone", "phone number", 10, 10),
      addressLine1: field("addressLine1", "delivery address", 5, 300), city: field("city", "city", 2, 100),
    });
  } else {
    throw new InputError("Choose an account setting.");
  }
  return Response.json({ user: accountDetails(user.id), delivery: deliveryProfile(user.id) ?? null }, { headers });
});

export const DELETE = endpoint(async () => {
  const user = await requireUser();
  const connection = storeDb();
  connection.transaction(() => {
    connection.prepare("DELETE FROM StoreDeliveryProfile WHERE userId=?").run(user.id);
    connection.prepare("DELETE FROM StoreAddress WHERE userId=?").run(user.id);
  })();
  return Response.json({ delivery: null }, { headers });
});
