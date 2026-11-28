import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ensureGenerationAvailable, currentBase, db, product, profile, publicRoot, currentProfileId } from "./db";
import { bottomsPrompt, editImage, editPrivateTryOn, faceModePrompt, fitMeasurementGuidance, model, privateTryOnPrompt, prompt, settings } from "./ai";
import { storeDb } from "./store";
import { composite, faceEditAlpha, maskPng, parseMask, validateFaceMark, registerGenerated, WIDTH, HEIGHT } from "./images";
import { readMedia, removeMedia, saveMedia } from "./media";
import { InputError } from "./http";
import { faceCompositeMask, faceRegistration, inspectFaceMode, inspectOriginalOutfit, verifyDressedPreview } from "./segmentation";
import sharp from "sharp";
import { readPrivateBase, validateFittingImage } from "./private-base";
import { assessSize } from "./size-algorithm";

type Result = {
  id: string; profileId: number; productId: string; status: string; photoVersion: number; maskVersion: number;
  generatedImagePath: string | null; finalImagePath: string | null; errorMessage: string | null;
};
export function result(id: string) {
  const row = db().prepare("SELECT * FROM TryOnResult WHERE id=? AND profileId=? AND status!='invalidated'").get(id,currentProfileId()) as Result | undefined;
  if (!row || row.profileId !== currentProfileId() || row.photoVersion !== profile().photoVersion) throw new InputError("Preview not found.", 404);
  return row;
}
export function resultView(row: Result, cached = false) {
  return { id: row.id, productId: row.productId, status: row.status, cached,
    error: row.errorMessage, image: row.finalImagePath && `/api/try-on/${row.id}?image=1`,
    download: row.finalImagePath && `/api/try-on/${row.id}?download=1` };
}
function markCacheHit(id:string){db().prepare("UPDATE TryOnResult SET cacheHits=cacheHits+1 WHERE id=? AND status='success'").run(id);}

async function readGarment(productId: string, imagePath: string) {
  const uploadId = /^\/api\/product-images\/([a-f0-9-]{36})$/.exec(imagePath)?.[1];
  if (!uploadId) return readFile(path.join(publicRoot, imagePath));
  const upload = storeDb().prepare("SELECT storageName FROM StoreProductImage WHERE id=? AND productId=?")
    .get(uploadId, productId) as { storageName: string } | undefined;
  if (!upload) throw new InputError("The product image is unavailable.", 409);
  return readMedia(upload.storageName);
}

export async function generatePrivateTryOn(productId: string, regenerate: boolean, progress: (stage: string) => void,
  edit = editPrivateTryOn, inspect = inspectOriginalOutfit, verify = verifyDressedPreview, size?: string) {
  progress("Preparing");
  const p = profile();
  const item = product(productId);
  if (!item?.tryOn) throw new InputError("Choose a garment eligible for virtual try-on.", 404);
  const category = item.category.toLowerCase();
  const garmentType: "top" | "bottom" | "dress" = category.includes("dress") ? "dress" :
    /bottom|skirt|trouser|pant|jean|short/.test(category) ? "bottom" : "top";
  const fitChecks = size ? assessSize(item, p, size) : [];
  const withFit = (view: ReturnType<typeof resultView>) => ({ ...view, size, fitChecks });
  const sizing = size ? ` Selected size: ${size}. ` + fitChecks.map(check =>
    `${check.area}: body ${check.value} cm, chart ${check.min ?? "up to"}–${check.max} cm (${check.status} range).`).join(" ") +
    " Reflect likely tightness or looseness in garment drape where supported by the measurements. Preserve the shopper's body shape." : "";
  const base = readPrivateBase(p.photoVersion);
  if (!p.normalizedPhotoPath || !base) throw new InputError("Prepare your private fitting profile in Settings first.", 409);
  const [original, garment] = await Promise.all([
    readMedia(p.normalizedPhotoPath),
    readGarment(productId, item.imagePath),
  ]);
  const selectedModel = model();
  const inputHash = createHash("sha256").update(JSON.stringify([
    "private-reference-v2", p.photoVersion, base.revision, productId, item.category, garmentType, selectedModel, settings, privateTryOnPrompt, fitMeasurementGuidance(p), ...(size ? [sizing] : []),
  ])).update(garment).digest("hex");
  const cached = () => db().prepare(`SELECT * FROM TryOnResult
    WHERE profileId=? AND inputHash=? AND status='success' ORDER BY rowid DESC LIMIT 1`).get(currentProfileId(),inputHash) as Result | undefined;
  if (!regenerate) {
    const prior = cached();
    if (prior) { markCacheHit(prior.id); return withFit(resultView(prior, true)); }
  }

  const originalOutfit = await inspect(original);
  const id = randomUUID();
  const prior = db().transaction(() => {
    if (p.photoVersion !== profile().photoVersion) throw new InputError("Your fitting photo changed. Try again.", 409);
    if (!regenerate) {
      const existing = cached();
      if (existing) return existing;
    }
    if (edit === editPrivateTryOn && !process.env.OPENAI_API_KEY?.trim()) {
      throw new InputError("Virtual try-on is temporarily unavailable. Please try again later.", 503);
    }
    ensureGenerationAvailable();
    db().prepare(`INSERT INTO TryOnResult
      (id,profileId,productId,model,inputHash,photoVersion,maskVersion,status,submitted)
      VALUES (?,?,?,?,?,?,?, 'running',1)`).run(id, currentProfileId(), productId, selectedModel, inputHash, p.photoVersion, p.maskVersion);
  }).immediate();
  if (prior) { markCacheHit(prior.id); return withFit(resultView(prior, true)); }

  let file: string | null = null;
  try {
    progress("Generating");
    const { image, usage } = await edit(base.image, garment, original, selectedModel, base.image.equals(original), garmentType, p, sizing);
    db().prepare("UPDATE TryOnResult SET usage=? WHERE id=? AND status='running'").run(usage ? JSON.stringify(usage) : null, id);
    progress("Processing");
    await validateFittingImage(image);
    await verify(image, originalOutfit, garmentType === "bottom");
    file = await saveMedia(image);
    const update = db().prepare("UPDATE TryOnResult SET status='success',finalImagePath=? WHERE id=? AND status='running'").run(file, id);
    if (!update.changes) throw new InputError("Your fitting photo changed during generation.", 409);
    return withFit(resultView(result(id)));
  } catch (error) {
    await removeMedia([file]);
    db().prepare("UPDATE TryOnResult SET status='failed',errorMessage=? WHERE id=? AND status='running'")
      .run(error instanceof InputError ? error.message : "The preview could not be processed.", id);
    throw error;
  }
}

export async function generate(productId: string, regenerate: boolean, progress: (stage: string) => void, edit = editImage, originalOnly = false) {
  progress("Preparing");
  const p = profile();
  const item = product(productId);
  if (!item?.tryOn) throw new InputError("Choose a garment eligible for virtual try-on.", 404);
  if (!p.normalizedPhotoPath || !p.maskPath) throw new InputError("Upload a photo and approve its clothing mask in Settings.", 409);
  const base = originalOnly ? undefined : currentBase(p);
  const bottoms = item.category === "Bottoms";
  if (bottoms && p.maskMode === "face") throw new InputError("Paint the trousers or shorts in fitting settings before trying on bottoms.", 409);
  let files: Buffer[];
  try {
    const uploadId = /^\/api\/product-images\/([a-f0-9-]{36})$/.exec(item.imagePath)?.[1];
    const upload = uploadId ? storeDb().prepare("SELECT storageName FROM StoreProductImage WHERE id=? AND productId=?")
      .get(uploadId, productId) as { storageName: string } | undefined : undefined;
    files = await Promise.all([readMedia(base?.imagePath ?? p.normalizedPhotoPath),
      upload ? readMedia(upload.storageName) : readGarment(productId, item.imagePath), readMedia(p.maskPath)]);
  } catch { throw new InputError("A required photo is missing. Check your profile and product images.", 409); }
  const [person, garment, mask] = files;
  const alpha = await parseMask(mask);
  const protectFace = p.maskMode === "face";
  if (protectFace) validateFaceMark(alpha);
  const selectedModel = model();
  const hash = createHash("sha256").update(JSON.stringify([currentProfileId(),p.photoVersion, p.maskVersion, productId, selectedModel, settings, protectFace ? faceModePrompt : bottoms ? bottomsPrompt : prompt, 2, base?.id, fitMeasurementGuidance(p)]));
  for (const file of files) hash.update(createHash("sha256").update(file).digest());
  const inputHash = hash.digest("hex");
  const silhouette = protectFace ? await inspectFaceMode(person) : null;
  const id = randomUUID();
  const cached = db().transaction(() => {
    const current = profile();
    if (p.photoVersion !== current.photoVersion || p.maskVersion !== current.maskVersion || (!originalOnly && base?.id !== currentBase(current)?.id)) {
      throw new InputError("The fitting profile changed. Please try again.", 409);
    }
    if (!regenerate) {
      const prior = db().prepare(`SELECT * FROM TryOnResult WHERE profileId=? AND inputHash=? AND status='success'
        ORDER BY rowid DESC LIMIT 1`).get(currentProfileId(),inputHash) as Result | undefined;
      if (prior) return prior;
    }
    if (edit === editImage && !process.env.OPENAI_API_KEY?.trim()) throw new InputError("Virtual try-on is temporarily unavailable. Please try again later.", 503);
    ensureGenerationAvailable();
    db().prepare(`INSERT INTO TryOnResult
      (id,profileId,productId,model,inputHash,photoVersion,maskVersion,status,submitted)
      VALUES (?,?,?,?,?,?,?, 'running',1)`).run(id, currentProfileId(), productId, selectedModel, inputHash, p.photoVersion, p.maskVersion);
  }).immediate();
  if (cached) { markCacheHit(cached.id); return resultView(cached, true); }

  const saved: string[] = [];
  try {
    progress("Generating");
    const apiMask = protectFace ? await maskPng(faceEditAlpha(alpha)) : mask;
    const garmentFile = originalOnly ? await sharp(garment).webp().toBuffer() : garment;
    const { image, usage } = await edit({ person, garment: garmentFile, mask: apiMask, selectedModel, protectFace, bottoms, measurements: p });
    db().prepare("UPDATE TryOnResult SET usage=? WHERE id=? AND status='running'").run(usage ? JSON.stringify(usage) : null, id);
    progress("Processing");
    let region = alpha;
    let alignedImage = image;
    if (silhouette) {
      const metadata = await sharp(image, { limitInputPixels: WIDTH * HEIGHT }).metadata();
      if (metadata.format !== "png" || metadata.width !== WIDTH || metadata.height !== HEIGHT) {
        throw new InputError("The generated photo changed framing.", 422);
      }
      let editedBody = await inspectFaceMode(image);
      const correction = faceRegistration(silhouette, editedBody);
      if (correction) {
        alignedImage = await registerGenerated(person, image, correction);
        editedBody = await inspectFaceMode(alignedImage);
      }
      region = faceCompositeMask(silhouette, editedBody, alpha);
    }
    const final = await composite(person, alignedImage, region, silhouette ? "verified-face-and-torso" : "check-protected-edges");
    const generatedPath = await saveMedia(image);
    saved.push(generatedPath);
    const finalPath = await saveMedia(final);
    saved.push(finalPath);
    const update = db().prepare(`UPDATE TryOnResult SET status='success',generatedImagePath=?,finalImagePath=?
      WHERE id=? AND profileId=? AND status='running' AND photoVersion=(SELECT photoVersion FROM UserProfile WHERE id=?)
      AND maskVersion=(SELECT maskVersion FROM UserProfile WHERE id=?)`).run(generatedPath, finalPath, id, currentProfileId(), currentProfileId(), currentProfileId());
    if (!update.changes) throw new InputError("Your fitting profile changed during generation.", 409);
    return resultView(result(id));
  } catch (error) {
    await removeMedia(saved);
    db().prepare("UPDATE TryOnResult SET status='failed',errorMessage=? WHERE id=? AND status='running'")
      .run(error instanceof InputError ? error.message : "The preview could not be processed.", id);
    throw error;
  }
}
