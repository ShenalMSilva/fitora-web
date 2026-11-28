import { randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { root } from "./db";

export function mediaPath(name: string) {
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp)$/.test(name)) throw new Error("Invalid media reference");
  return path.join(root, "media", name);
}
export async function saveMedia(bytes: Buffer, extension = "png") {
  const filename = `${randomUUID()}.${extension}`;
  await writeFile(mediaPath(filename), bytes, { flag: "wx" });
  return filename;
}
export const readMedia = (name: string) => readFile(mediaPath(name));
export async function removeMedia(names: (string | null)[]) {
  await Promise.all(names.map(async name => {
    if (!name) return;
    try { await unlink(mediaPath(name)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error("Could not remove local media", error);
    }
  }));
}
export async function showMedia(name: string | null, download = false) {
  if (!name) return Response.json({ error: "Image not found." }, { status: 404 });
  try {
    return new Response(new Uint8Array(await readMedia(name)), { headers: {
      "Content-Type": "image/png", "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(download ? { "Content-Disposition": 'attachment; filename="fitora-preview.png"' } : {}),
    } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return Response.json({ error: "Image not found." }, { status: 404 });
  }
}
