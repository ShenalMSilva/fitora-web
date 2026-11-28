import { endpoint, json } from "@/lib/http";
import { requireUser } from "@/lib/store";
import { staffWorkspace, updateWorkspace } from "@/lib/staff-workspace";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
export const GET = endpoint(async () => Response.json(staffWorkspace(await requireUser()), { headers }));
export const PATCH = endpoint(async request => Response.json(updateWorkspace(await requireUser(), await json(request)), { headers }));
