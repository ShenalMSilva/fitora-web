import { randomUUID } from "node:crypto";
import { editBase, model } from "./ai";
import { ensureGenerationAvailable, currentBase, db, profile, profileView, currentProfileId } from "./db";
import { InputError } from "./http";
import { composite, parseMask } from "./images";
import { readMedia, removeMedia, saveMedia } from "./media";

export async function prepareBase(photoVersion: number, maskVersion: number, edit = editBase) {
  const p = profile();
  if (p.maskMode !== "clothing" || !p.normalizedPhotoPath || !p.maskPath || p.photoVersion !== photoVersion || p.maskVersion !== maskVersion) {
    throw new InputError("Save the current clothing mask before preparing a fitting base.", 409);
  }
  if (currentBase(p)) return profileView(p);
  const [person, mask] = await Promise.all([readMedia(p.normalizedPhotoPath), readMedia(p.maskPath)]);
  const alpha = await parseMask(mask);
  const id = randomUUID();
  const reserved = db().transaction(() => {
    const latest = profile();
    if (latest.photoVersion !== photoVersion || latest.maskVersion !== maskVersion) {
      throw new InputError("Your photo or mask changed. Review the current mask and try again.", 409);
    }
    if (currentBase(latest)) return false;
    if (edit === editBase && !process.env.OPENAI_API_KEY?.trim()) {
      throw new InputError("Virtual try-on is temporarily unavailable. Please try again later.", 503);
    }
    ensureGenerationAvailable();
    db().prepare("INSERT INTO FittingBase (id,profileId,photoVersion,maskVersion,status) VALUES (?,?,?,?, 'running')")
      .run(id, currentProfileId(), photoVersion, maskVersion);
    return true;
  }).immediate();
  if (!reserved) return profileView();

  let file: string | null = null;
  try {
    const { image } = await edit({ person, mask, selectedModel: model(), measurements: p });
    file = await saveMedia(await composite(person, image, alpha));
    const update = db().prepare("UPDATE FittingBase SET imagePath=?,status='success' WHERE id=? AND status='running'")
      .run(file, id);
    if (!update.changes) throw new InputError("Your photo or mask changed during generation.", 409);
  } catch (error) {
    await removeMedia([file]);
    db().prepare("UPDATE FittingBase SET status='failed' WHERE id=? AND status='running'").run(id);
    throw error;
  }
  return profileView();
}
