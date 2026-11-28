import { staffAdministration } from "@/lib/staff-workspace";
import { endpoint, InputError, json } from "@/lib/http";
import { assignableRoles, createStaffAccount, listStaff, requireUser, updateStaffAccount } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  const actor = await requireUser();
  return Response.json({ staff: listStaff(actor), assignableRoles: assignableRoles(actor), actorId: actor.id, ...staffAdministration(actor) }, { headers: { "Cache-Control": "no-store" } });
});
export const POST = endpoint(async request => {
  const actor = await requireUser(); const body = await json(request);
  if (typeof body.name !== "string" || typeof body.email !== "string" || typeof body.password !== "string" || typeof body.role !== "string") {
    throw new InputError("Complete each staff account field.");
  }
  if (body.deliveryRoute !== undefined && typeof body.deliveryRoute !== "string") throw new InputError("Enter a valid delivery route name.");
  return Response.json({ staffMember: await createStaffAccount(actor, body as { name: string; email: string; password: string; role: string; deliveryRoute?: string }) }, { status: 201 });
});
export const PATCH = endpoint(async request => {
  const actor = await requireUser(); const body = await json(request);
  if (typeof body.id !== "string" || (body.role !== undefined && typeof body.role !== "string") ||
      (body.active !== undefined && typeof body.active !== "boolean") ||
      (body.name !== undefined && typeof body.name !== "string") || (body.email !== undefined && typeof body.email !== "string") ||
      (body.deliveryRoute !== undefined && typeof body.deliveryRoute !== "string") ||
      (body.restricted !== undefined && (!Array.isArray(body.restricted) || body.restricted.some(p => typeof p !== "string")))) throw new InputError("Choose a staff member and valid access update.");
  return Response.json({ staffMember: updateStaffAccount(actor, body.id, { role: body.role as string | undefined, active: body.active as boolean | undefined, name: body.name as string | undefined,
    email: body.email as string | undefined, deliveryRoute: body.deliveryRoute as string | undefined, restricted: body.restricted as string[] | undefined }) });
});
