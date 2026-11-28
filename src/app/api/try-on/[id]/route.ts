import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { InputError, endpoint } from "@/lib/http";
import { showMedia } from "@/lib/media";
import { result, resultView } from "@/lib/tryon";
import { requireFittingOwner, withUserFittingProfile } from "@/lib/store";
export const runtime = "nodejs";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return endpoint(async req => {
    const user = await requireFittingOwner();
    const { id } = await params;
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new InputError("Preview not found.", 404);
    return withUserFittingProfile(user, async () => {
      const row = result(id);
      const query = new URL(req.url).searchParams;
      if (query.has("download")) {
        const response = await showMedia(row.finalImagePath, true);
        if (!response.ok) return response;
        const bytes = await response.arrayBuffer();
        const digest = createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
        db().prepare("UPDATE TryOnResult SET downloadDigest=? WHERE id=? AND profileId=?").run(digest, row.id, row.profileId);
        return new Response(bytes, { headers: response.headers });
      }
      if (query.has("image")) return showMedia(row.finalImagePath);
      return Response.json(resultView(row), { headers: { "Cache-Control": "no-store" } });
    });
  })(request);
}
