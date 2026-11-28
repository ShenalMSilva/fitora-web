import path from "node:path";
import { existsSync } from "node:fs";
import { root, type MaskMode } from "./db";
import sharp from "sharp";
import { HEIGHT, WIDTH, maskPng, parseMask, validateFaceMark } from "./images";
import { InputError } from "./http";

type Segment = { label: string; score: number | null; mask: { data: ArrayLike<number>; width: number; height: number } };
type Segmenter = (input: unknown) => Promise<Segment[]>;
let segmenter: Promise<Segmenter> | undefined;
const isUpper = (label: string) => /^upper[-_ ](?:clothes|clothing)$/i.test(label);
const isFace = (label: string) => /^face$/i.test(label);
const isHead = (label: string) => /^(face|hair|hat|sunglasses)$/i.test(label);
const isArm = (label: string) => /arm/i.test(label);

async function segments(photo: Buffer) {
  const model = process.env.FITORA_SEGMENTATION_MODEL?.trim() || path.join(root, "models", "segformer-clothes");
  if (!existsSync(path.join(model, "config.json"))) throw new Error("Local segmentation model is unavailable");
  const { env, pipeline, RawImage } = await import("@huggingface/transformers");
  const location = path.resolve(/*turbopackIgnore: true*/ model);
  env.allowRemoteModels = false;
  env.localModelPath = path.dirname(location);
  segmenter ??= pipeline("image-segmentation", path.basename(location), { dtype: "fp32", device: "cpu" })
    .then(value => value as unknown as Segmenter).catch(error => { segmenter = undefined; throw error; });
  const rgb = await sharp(photo).toColourspace("srgb").removeAlpha().raw().toBuffer();
  return (await segmenter)(new RawImage(new Uint8ClampedArray(rgb), WIDTH, HEIGHT, 3));
}

async function segmentMask(labels: Segment[], select: (label: string) => boolean) {
  const result = Buffer.alloc(WIDTH * HEIGHT);
  for (const label of labels.filter(l => select(l.label) && (l.score === null || l.score >= 0.6))) {
    const { width, height, data } = label.mask;
    const raw = Buffer.from(Array.from(data));
    const pixels = width === WIDTH && height === HEIGHT ? raw : await sharp(raw, { raw: { width, height, channels: 1 } })
      .resize(WIDTH, HEIGHT, { fit: "fill", kernel: "nearest" }).greyscale().raw().toBuffer();
    for (let i = 0; i < result.length; i++) if (pixels[i] > 127) result[i] = 1;
  }
  return result;
}

export async function automaticMask(photo: Buffer, mode: MaskMode = "clothing") {
  try {
    const labels = await segments(photo);
    const pixels = await segmentMask(labels, mode === "face" ? isFace : isUpper);
    const alpha = pixels.map(pixel => pixel ? 0 : 255);
    const mask = await maskPng(alpha);
    await parseMask(mask);
    if (mode === "face") validateFaceMark(alpha);
    return { mask, note: mode === "face"
      ? "Blue protects your face. Check that it covers your forehead, cheeks and chin, then save."
      : "Review the suggested mask around the collar, sleeves and hands, then approve it." };
  } catch {
    return { note: mode === "face"
      ? "Automatic face detection was unavailable. Use the brush to mark just your face."
      : "Automatic masking could not identify a reliable shirt region. Use the brush to mark it manually." };
  }
}

type Body = { upper: Buffer; arms: Buffer; head: Buffer; face?: Buffer };
async function body(photo: Buffer): Promise<Body> {
  const labels = await segments(photo);
  const [upper, arms, head, face] = await Promise.all([
    segmentMask(labels, isUpper), segmentMask(labels, isArm), segmentMask(labels, isHead), segmentMask(labels, isFace),
  ]);
  return { upper, arms, head, face };
}

function centeredRun(mask: Buffer, y: number, center: number) {
  const offset = y * WIDTH;
  if (!mask[offset + center]) return null;
  let left = center, right = center;
  while (left > 0 && mask[offset + left - 1]) left--;
  while (right < WIDTH - 1 && mask[offset + right + 1]) right++;
  return { left, right, width: right - left + 1 };
}

function markGeometry(mask: Buffer) {
  let count = 0, sumX = 0, sumY = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    count++;
    sumX += i % WIDTH;
    sumY += Math.floor(i / WIDTH);
  }
  return count >= 250 ? { x: sumX / count, y: sumY / count, size: Math.sqrt(count) } : null;
}

function matchingGeometry(original: Body, generated: Body) {
  const originalFace = original.face && markGeometry(original.face);
  const generatedFace = generated.face && markGeometry(generated.face);
  // Compare like-for-like. Fall back to the full head if a face label is weak.
  const before = originalFace && generatedFace ? originalFace : markGeometry(original.head);
  const after = originalFace && generatedFace ? generatedFace : markGeometry(generated.head);
  return { before, after };
}

const headAlignmentError = () =>
  new InputError("FITORA couldn't line up the generated photo with your original head and pose.", 422);

export function faceRegistration(original: Body, generated: Body) {
  const { before, after } = matchingGeometry(original, generated);
  if (!before || !after) throw headAlignmentError();
  const scale = before.size / after.size;
  const shift = Math.hypot(after.x - before.x, after.y - before.y);
  if (shift <= Math.max(10, before.size * 0.18) && scale >= 0.85 && scale <= 1.18) return null;
  // Size from segmentation can vary a little between otherwise aligned photos.
  // Prefer a translation unless the difference suggests that the framing changed.
  const resize = scale < 0.85 || scale > 1.18 ? scale : 1;
  if (resize < 0.80 || resize > 1.24 || shift > Math.max(72, before.size * 0.70)) {
    throw headAlignmentError();
  }
  return { scale: resize, left: before.x - after.x * resize, top: before.y - after.y * resize };
}

export function faceCompositeMask(original: Body, generated: Body, face: Buffer) {
  const { before, after } = matchingGeometry(original, generated);
  if (!before || !after || Math.hypot(after.x - before.x, after.y - before.y) > Math.max(14, before.size * 0.24) ||
      after.size < before.size * 0.75 || after.size > before.size * 1.3) {
    throw headAlignmentError();
  }
  const center = Math.round(before.x);
  const rows: number[] = [];
  for (let y = 0; y < HEIGHT; y++) {
    if ((centeredRun(original.upper, y, center)?.width ?? 0) >= 30) rows.push(y);
  }
  if (rows.length < 40) {
    throw new InputError("FITORA couldn't verify the original torso. Use a clear, front-facing photo.", 422);
  }

  // The middle of the torso is more stable than the shoulder, sleeve and hem.
  const torso = rows.slice(Math.floor(rows.length * 0.28), Math.ceil(rows.length * 0.72));
  let stable = 0, comparable = 0, tooWide = 0, tooNarrow = 0;
  for (const y of torso) {
    const old = centeredRun(original.upper, y, center)!;
    const next = centeredRun(generated.upper, y, center);
    if (!next) continue;
    comparable++;
    const coreRadius = Math.floor(old.width * 0.23);
    if (next.left <= center - coreRadius && next.right >= center + coreRadius) stable++;
    if (next.left < old.left - old.width * 0.13 || next.right > old.right + old.width * 0.13) tooWide++;
    if (next.width < old.width * 0.72) tooNarrow++;
  }
  if (stable < torso.length * 0.68 || tooWide > comparable * 0.5 || tooNarrow > comparable * 0.65) {
    throw new InputError("The new top shifted or changed the width of your torso too much. Try another preview or use a photo with a more fitted top.", 422);
  }

  // Repaint the old garment even where the new silhouette has shorter sleeves.
  // Localize additions to the original outline plus a small seam allowance.
  const alpha = Buffer.alloc(WIDTH * HEIGHT, 255);
  const firstRow = Math.max(0, rows[0] - 30);
  const lastRow = Math.min(HEIGHT - 1, rows.at(-1)! + 18);
  const offsets = [[0, 0], [-8, 0], [8, 0], [0, -8], [0, 8], [-5, -5], [5, -5], [-5, 5], [5, 5]];
  for (let y = firstRow; y <= lastRow; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = y * WIDTH + x;
      if (!face[i] || original.head[i] || (original.arms[i] && !generated.upper[i])) continue;
      if (original.upper[i] || original.arms[i]) {
        alpha[i] = 0;
        continue;
      }
      for (const [dx, dy] of offsets) {
        if (x + dx < 0 || x + dx >= WIDTH || y + dy < 0 || y + dy >= HEIGHT) continue;
        const neighbor = (y + dy) * WIDTH + x + dx;
        if (original.upper[neighbor] || (generated.upper[i] && original.arms[neighbor])) {
          alpha[i] = 0;
          break;
        }
      }
    }
  }
  return alpha;
}
type Outfit = { upper: Buffer; trousers: Buffer };
const isTrousers = (label: string) => /^(pants|trousers)$/i.test(label);
async function outfit(photo: Buffer): Promise<Outfit> {
  const labels = await segments(photo);
  const [upper, trousers] = await Promise.all([segmentMask(labels, isUpper), segmentMask(labels, isTrousers)]);
  return { upper, trousers };
}

export async function inspectOriginalOutfit(photo: Buffer) {
  try {
    const original = await outfit(photo);
    if ([original.upper, original.trousers].some(pixels => pixels.reduce((sum, pixel) => sum + pixel, 0) < 2500)) throw new Error();
    return original;
  } catch {
    throw new InputError("Use a clear photo with your top and trousers visible. FITORA checks them before generating a fully dressed preview.", 422);
  }
}

export async function verifyDressedPreview(image: Buffer, original: Outfit, bottoms = false) {
  try {
    const generated = await outfit(image);
    function coverage(old: Buffer, replacement: Buffer) {
      let total = 0, matched = 0;
      for (let i = 0; i < old.length; i++) {
        total += old[i];
        if (old[i] && replacement[i]) matched++;
      }
      return matched / total;
    }
    if (coverage(original.upper, generated.upper) < 0.36 ||
        coverage(original.trousers, generated.trousers) < (bottoms ? 0.20 : 0.58)) throw new Error();
  } catch {
    throw new InputError(bottoms ? "FITORA couldn't verify the new bottoms. Try a photo that shows your legs clearly." : "FITORA couldn't verify a fully dressed preview with the original trousers. Try a clearer photo or select a different top.", 422);
  }
}

export async function inspectFaceMode(photo: Buffer) {
  try {
    const silhouette = await body(photo);
    if (!silhouette.upper.some(Boolean) || !silhouette.head.some(Boolean)) throw new Error("Missing person or top");
    return silhouette;
  } catch {
    throw new InputError("Face protection needs a clear, front-facing photo and the local body segmentation model.", 422);
  }
}
