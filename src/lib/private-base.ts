import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { editPrivateBase } from "./ai";
import { db, ensureGenerationAvailable, profile, profileView, currentProfileId } from "./db";
import { HEIGHT, WIDTH } from "./images";
import { InputError } from "./http";
import { readMedia } from "./media";

export async function validateFittingImage(image: Buffer) {
  try {
    const metadata = await sharp(image, { limitInputPixels: WIDTH * HEIGHT }).metadata();
    if (metadata.format !== "png" || metadata.width !== WIDTH || metadata.height !== HEIGHT) throw new Error();
    // Decode the full image before persisting it.
    await sharp(image, { limitInputPixels: WIDTH * HEIGHT }).raw().toBuffer();
  } catch {
    throw new InputError("We couldn't prepare your fitting reference. Please try again.", 422);
  }
}

export function readPrivateBase(version: number) {
  return db().prepare("SELECT image,revision FROM PrivateFittingBaseByProfile WHERE profileId=? AND photoVersion=? AND status='ready'")
    .get(currentProfileId(), version) as { image: Buffer; revision: string } | undefined;
}

export function useOriginalAsPrivateBase(version: number) {
  return preparePrivateBase(version, async photo => ({ image: Buffer.from(photo), usage: undefined }));
}

export async function preparePrivateBase(version: number, edit = editPrivateBase) {
  const p = profile();
  if (!p.normalizedPhotoPath || p.photoVersion !== version) throw new InputError("Upload or select your current photo first.", 409);
  const token = randomUUID();
  const reserved = db().transaction(() => {
    if (profile().photoVersion !== version) throw new InputError("Your photo changed. Try again.", 409);
    if (readPrivateBase(version)) return false;
    if (edit === editPrivateBase && !process.env.OPENAI_API_KEY?.trim()) {
      throw new InputError("Virtual fitting setup is temporarily unavailable. Please try again later.", 503);
    }
    ensureGenerationAvailable();
    db().prepare(`INSERT INTO PrivateFittingBaseByProfile (profileId,photoVersion,status,revision) VALUES (?,?, 'running',?)
      ON CONFLICT(profileId,photoVersion) DO UPDATE SET status='running',image=NULL,revision=excluded.revision,createdAt=CURRENT_TIMESTAMP`)
      .run(currentProfileId(), version, token);
    return true;
  }).immediate();
  if (!reserved) return profileView();
  try {
    const { image } = await edit(await readMedia(p.normalizedPhotoPath), p);
    await validateFittingImage(image);
    const update = db().prepare("UPDATE PrivateFittingBaseByProfile SET image=?,status='ready' WHERE profileId=? AND photoVersion=? AND revision=? AND status='running'")
      .run(image, currentProfileId(), version, token);
    if (!update.changes) throw new InputError("Your photo changed during preparation.", 409);
    return profileView();
  } catch (error) {
    db().prepare("UPDATE PrivateFittingBaseByProfile SET status='failed',image=NULL WHERE profileId=? AND photoVersion=? AND revision=? AND status='running'")
      .run(currentProfileId(), version, token);
    throw error;
  }
}
