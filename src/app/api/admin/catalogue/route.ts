import { randomUUID } from "node:crypto";
import { endpoint, InputError, json } from "@/lib/http";
import { catalogueOptions, requirePermission, requireUser, storeDb } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  const user = await requireUser(); requirePermission(user, "products.read");
  return Response.json(catalogueOptions(), { headers: { "Cache-Control": "no-store" } });
});
export const POST = endpoint(async request => {
  const user = await requireUser(); requirePermission(user, "products.update");
  const body = await json(request); const type = body.type; const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  if (!/^(category|brand|collection)$/.test(String(type)) || name.length < 2) throw new InputError("Choose a catalogue list and enter a name.");
  const table = type === "category" ? "StoreCategory" : type === "brand" ? "StoreBrand" : "StoreCollection";
  const connection = storeDb();
  try { connection.prepare(`INSERT INTO ${table}(id,name) VALUES (?,?)`).run(randomUUID(), name); }
  catch { throw new InputError("That catalogue name already exists.", 409); }
  return Response.json({ options: catalogueOptions() }, { status: 201 });
});
