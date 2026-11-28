import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { readMedia } from "./media";
import { storeDb } from "./store";

type Candidate = { id: string; imagePath: string };

async function thumbnail(candidate: Candidate) {
  const upload = /^\/api\/product-images\/([\w-]+)$/.exec(candidate.imagePath);
  let bytes: Buffer;
  if (upload) {
    const row = storeDb().prepare("SELECT storageName FROM StoreProductImage WHERE id=? AND productId=?")
      .get(upload[1], candidate.id) as { storageName: string | null } | undefined;
    if (!row?.storageName) return null;
    bytes = await readMedia(row.storageName);
  } else {
    if (!/^\/(?!\/)[\w./-]+$/.test(candidate.imagePath) || candidate.imagePath.split("/").includes("..")) return null;
    bytes = await readFile(path.join(process.cwd(), "public", candidate.imagePath));
  }
  return sharp(bytes, { limitInputPixels: 16000000 }).rotate().resize(124, 140, {
    fit: "contain", background: "#ffffff",
  }).jpeg().toBuffer();
}

export async function cataloguePhotoSheets(candidates: Candidate[]) {
  const limit = 48;
  const photos = (await Promise.all(candidates.slice(0, limit).map(async candidate => {
    const photo = await thumbnail(candidate).catch(() => null);
    return photo ? { id: candidate.id, photo } : null;
  }))).filter(row => row !== null);
  const sheets = [];
  for (let start = 0; start < photos.length; start += 12) {
    const batch = photos.slice(start, start + 12);
    const tiles = batch.flatMap(({ photo }, index) => {
      const left = index % 4 * 128;
      const top = Math.floor(index / 4) * 168;
      const label = Buffer.from(`<svg width="124" height="24"><text x="6" y="18" font-size="18" font-family="sans-serif">${start + index + 1}</text></svg>`);
      return [{ input: photo, left, top }, { input: label, left, top: top + 140 }];
    });
    const jpeg = await sharp({ create: { width: 512, height: Math.ceil(batch.length / 4) * 168, channels: 3, background: "#ffffff" } })
      .composite(tiles).jpeg({ quality: 82 }).toBuffer();
    sheets.push({ url: "data:image/jpeg;base64," + jpeg.toString("base64"),
      labels: batch.map(({ id }, index) => `${start + index + 1}: ${id}`).join(", ") });
  }
  return { sheets, ids: new Set(photos.map(row => row.id)), complete: photos.length === candidates.length };
}
