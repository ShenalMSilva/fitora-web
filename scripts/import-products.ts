import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { products } from "../src/lib/catalogue";

async function main() {
  const source = process.argv[2] ?? process.env.TEMP;
  if (!source) throw new Error("Provide the directory containing the supplied sample photos.");
  await mkdir("public/src", { recursive: true });
  let imported = 0;
  for (const [id, , , , , attachment] of products) {
    const filename = path.join(source, `codex-clipboard-${attachment}.png`);
    try {
      await sharp(filename).autoOrient().resize({ width: 1000, withoutEnlargement: true })
        .webp({ quality: 91 }).toFile(`public/src/${id}.webp`);
      imported++;
    } catch (error) {
      if (!String(error).includes("Input file is missing")) throw error;
      console.warn(`Missing supplied photo for ${id}.`);
    }
  }
  console.log(`Imported ${imported}/${products.length} product photos.`);
  if (imported !== products.length) process.exitCode = 1;
}
void main();
