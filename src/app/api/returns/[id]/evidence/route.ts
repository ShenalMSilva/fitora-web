import { endpoint } from "@/lib/http";
import { returnEvidence } from "@/lib/returns";
import { requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async (_request, context?: {params:Promise<{id:string}>}) =>
  new Response(new Uint8Array(returnEvidence(await requireUser(),(await context!.params).id)),{ headers: {
    "Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
  }}));
