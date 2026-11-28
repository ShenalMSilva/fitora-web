import sharp from "sharp";
import { InputError } from "./http";

export const WIDTH = 1024;
export const HEIGHT = 1536;
export const PHOTO_LIMIT = 12 * 1024 * 1024;
export const MASK_LIMIT = 4_000_000;
export async function normalize(input: Buffer) {
  try {
    const image = sharp(input, { limitInputPixels: 35_000_000, failOn: "error" });
    const { width = 0, height = 0, format, pages = 1 } = await image.metadata();
    if (format !== "jpeg" && format !== "png" && format !== "webp") throw new Error();
    if (width < 320 || height < 320 || pages !== 1) throw new Error();
    return {
      extension: format === "jpeg" ? "jpg" : format,
      png: await image.autoOrient().flatten({ background: "#eeeae5" })
        .resize(WIDTH, HEIGHT, { fit: "contain", background: "#eeeae5" })
        .toColourspace("srgb").removeAlpha().png().toBuffer(),
    };
  } catch { throw new InputError("Use a single JPG, PNG, or WebP image with both sides at least 320 pixels and under 35 megapixels."); }
}
export async function parseMask(input: Buffer) {
  try {
    if (input.length >= MASK_LIMIT) throw new Error();
    const mask = sharp(input, { limitInputPixels: WIDTH * HEIGHT });
    const meta = await mask.metadata();
    if (meta.format !== "png" || !meta.hasAlpha || meta.width !== WIDTH || meta.height !== HEIGHT) throw new Error();
    const rgba = await mask.ensureAlpha().toColourspace("srgb").raw().toBuffer();
    const alpha = Buffer.alloc(WIDTH * HEIGHT);
    let count = 0;
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = rgba[i * 4 + 3] < 128 ? 0 : 255;
      if (!alpha[i]) count++;
    }
    if (count < 250 || count / alpha.length > 0.45) throw new Error();
    return alpha;
  } catch { throw new InputError("Paint only the garment. The mask must match your photo and include a visible, limited edit area."); }
}
export function validateFaceMark(mark: Uint8Array) {
  let left = WIDTH, right = -1, top = HEIGHT, bottom = -1, count = 0;
  for (let i = 0; i < mark.length; i++) {
    if (mark[i]) continue;
    const x = i % WIDTH, y = Math.floor(i / WIDTH);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    count++;
  }
  if (count < 250 || right - left > WIDTH * 0.45 || bottom - top > HEIGHT * 0.30) {
    throw new InputError("Mark just your face, from your forehead to your chin. Use a photo taken farther away if your face fills the frame.");
  }
}

export const faceEditAlpha = (marked: Buffer) => marked.map(value => value ? 0 : 255);

export async function maskPng(alpha: Uint8Array) {
  const rgba = Buffer.alloc(alpha.length * 4);
  for (let i = 0; i < alpha.length; i++) rgba[i * 4 + 3] = alpha[i];
  return sharp(rgba, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } }).png().toBuffer();
}
export async function registerGenerated(original: Buffer, image: Buffer,
  transform: { scale: number; left: number; top: number }) {
  const width = Math.round(WIDTH * transform.scale);
  const height = Math.round(HEIGHT * transform.scale);
  const left = Math.round(transform.left), top = Math.round(transform.top);
  const cropLeft = Math.max(0, -left), cropTop = Math.max(0, -top);
  const destinationLeft = Math.max(0, left), destinationTop = Math.max(0, top);
  const overlapWidth = Math.min(width - cropLeft, WIDTH - destinationLeft);
  const overlapHeight = Math.min(height - cropTop, HEIGHT - destinationTop);
  if (overlapWidth <= 0 || overlapHeight <= 0) throw new InputError("The generated photo could not be placed on the original.", 422);
  const resized = await sharp(image).resize(width, height, { fit: "fill" }).png().toBuffer();
  const overlap = await sharp(resized).extract({
    left: cropLeft, top: cropTop, width: overlapWidth, height: overlapHeight,
  }).png().toBuffer();
  return sharp(original).composite([{ input: overlap, left: destinationLeft, top: destinationTop }]).png().toBuffer();
}

export async function composite(original: Buffer, generated: Buffer, alpha: Buffer,
  alignment: "check-protected-edges" | "verified-face-and-torso" = "check-protected-edges") {
  const source = sharp(generated, { limitInputPixels: WIDTH * HEIGHT });
  const meta = await source.metadata();
  if (meta.format !== "png" || meta.width !== WIDTH || meta.height !== HEIGHT) {
    throw new InputError("The generated photo changed framing. Try again with a tighter mask.", 422);
  }
  const [base, edit] = await Promise.all([sharp(original), source].map(image =>
    image.toColourspace("srgb").removeAlpha().raw().toBuffer()));
  if (alignment === "check-protected-edges" && !hasAlignedStructure(base, edit, alpha)) {
    throw new InputError("The generated garment did not align with your photo. Review the mask around the collar, sleeves, and hands before trying again.", 422);
  }
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i]) continue;
    const j = i * 3;
    const edge = i < WIDTH || i >= alpha.length - WIDTH || i % WIDTH === 0 ||
      i % WIDTH === WIDTH - 1 || alpha[i - 1] || alpha[i + 1] || alpha[i - WIDTH] || alpha[i + WIDTH];
    const weight = edge ? 0.55 : 1;
    for (let c = 0; c < 3; c++) base[j+c] = Math.round(base[j+c] + (edit[j+c] - base[j+c]) * weight);
  }
  return sharp(base, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).png().toBuffer();
}

function hasAlignedStructure(base: Buffer, edit: Buffer, alpha: Buffer) {
  const luminance = (image: Buffer, pixel: number) => {
    const i = pixel * 3;
    return 0.2126 * image[i] + 0.7152 * image[i + 1] + 0.0722 * image[i + 2];
  };
  const shoulder = { dot: 0, original: 0, edited: 0, samples: 0 };
  const background = { dot: 0, original: 0, edited: 0, samples: 0 };
  const step = 3;
  for (let y = 20; y < HEIGHT - 20; y += 3) {
    for (let x = 20; x < WIDTH - 20; x += 3) {
      const i = y * WIDTH + x;
      if (!alpha[i] || !alpha[i-step] || !alpha[i+step] || !alpha[i-step*WIDTH] || !alpha[i+step*WIDTH]) continue;
      const dx = luminance(base, i+step) - luminance(base, i-step);
      const dy = luminance(base, i+step*WIDTH) - luminance(base, i-step*WIDTH);
      const strength = dx*dx + dy*dy;
      if (strength < 225) continue;

      const ex = luminance(edit, i+step) - luminance(edit, i-step);
      const ey = luminance(edit, i+step*WIDTH) - luminance(edit, i-step*WIDTH);
      const near = !alpha[i-20] || !alpha[i+20] || !alpha[i-20*WIDTH] || !alpha[i+20*WIDTH];
      const group = near ? shoulder : background;
      // Compare edge direction instead of absolute color, and cap the weight of any one edge.
      const baseScale = Math.sqrt(strength);
      const editScale = Math.max(12, Math.hypot(ex, ey));
      group.dot += (dx*ex + dy*ey) / (baseScale * editScale);
      group.original += 1;
      group.edited += Math.hypot(ex, ey) >= 12 ? 1 : 0;
      group.samples++;
    }
  }
  const groups = [shoulder, background].filter(group => group.samples >= 30);
  // The nearby strip can change as a new garment meets the mask. Use clear
  // structure farther away as a second signal, and reject edits with no evidence of alignment.
  return groups.length > 0 && groups.some(group =>
    group.dot / group.original >= 0.55 && group.edited / group.samples >= 0.6) &&
    (background.samples < 30 || background.dot / background.original >= 0.42);
}