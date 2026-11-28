import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { womenswearProducts } from "../src/lib/womenswear-catalogue";

async function main() {
  const source = process.argv[2] ?? "C:/Users/user/Downloads";
  await mkdir("public/src", { recursive: true });
  for (const item of womenswearProducts) {
    const input = path.join(source, item.file);
    let image = sharp(input).rotate();
    if (item.id === "womens-ruffle-sleeve-blouse") {
      const meta = await image.metadata();
      const width = meta.width ?? 720;
      const top = Math.round((meta.height ?? 1600) * 0.12);
      const height = Math.round((meta.height ?? 1600) * 0.53);
      image = sharp(input).rotate().extract({ left:0, top, width, height });
    }
    await image.resize({ width:1000, withoutEnlargement:true }).webp({quality:90}).toFile(`public${item.imagePath}`);
  }
  console.log(`Prepared ${womenswearProducts.length} product photos in public/src.`);
}
void main();
