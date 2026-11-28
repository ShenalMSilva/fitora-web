import { db, profile, profileView, invalidateBases, currentProfileId, type MaskMode } from "./db";
import { removeMedia, readMedia, saveMedia } from "./media";
import { automaticMask } from "./segmentation";
import { InputError } from "./http";
import { normalize, maskPng, parseMask, validateFaceMark } from "./images";

export async function updatePhoto(original?: Buffer, suggestMask = true) {
  const profileId = currentProfileId();
  const files: string[] = [];
  let committed = false;
  try {
    let originalPath = null;
    let photoPath = null;
    if (original) {
      const normalized = await normalize(original);
      originalPath = await saveMedia(original, normalized.extension);
      files.push(originalPath);
      photoPath = await saveMedia(normalized.png);
      files.push(photoPath);
    }
    const state = db().transaction(() => {
      const old = profile();
      const previews = db().prepare("SELECT generatedImagePath, finalImagePath FROM TryOnResult WHERE profileId=?").all(profileId) as
        { generatedImagePath: string | null; finalImagePath: string | null }[];
      db().prepare(`UPDATE UserProfile SET originalPhotoPath=?,normalizedPhotoPath=?,draftPath=NULL,
        maskPath=NULL,maskNote=NULL,maskMode='face',draftMode='face',photoVersion=photoVersion+1,maskVersion=maskVersion+1,updatedAt=CURRENT_TIMESTAMP WHERE id=?`)
        .run(originalPath, photoPath, profileId);
      db().prepare(`UPDATE TryOnResult SET status='invalidated',generatedImagePath=NULL,finalImagePath=NULL,
        errorMessage=NULL,inputHash='' WHERE profileId=?`).run(profileId);
      db().prepare("DELETE FROM PrivateFittingBaseByProfile WHERE profileId=?").run(profileId);
      return { old, previews, baseFiles: invalidateBases(profileId), version: profile().photoVersion };
    }).immediate();
    committed = true;
    await removeMedia([state.old.originalPhotoPath, state.old.normalizedPhotoPath, state.old.maskPath, state.old.draftPath,
      ...state.baseFiles, ...state.previews.flatMap(p => [p.generatedImagePath, p.finalImagePath])]);
    return photoPath && suggestMask ? draftMask(state.version) : profileView();
  } finally {
    if (!committed) await removeMedia(files);
  }
}
export async function draftMask(version: number, mode: MaskMode = "face") {
  const current = profile();
  if (!current.normalizedPhotoPath || version !== current.photoVersion) throw new InputError("Upload a current photo first.", 409);
  const { mask, note } = await automaticMask(await readMedia(current.normalizedPhotoPath), mode);
  const draft = mask ? await saveMedia(mask) : null;
  const update = db().transaction(() => {
    const row = profile();
    if (row.photoVersion !== version || row.maskVersion !== current.maskVersion) return null;
    db().prepare("UPDATE UserProfile SET draftPath=?,maskNote=?,draftMode=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?").run(draft, note, mode, currentProfileId());
    return row;
  }).immediate();
  if (!update) {
    await removeMedia([draft]);
    throw new InputError("Your profile changed. Open the current photo and try again.", 409);
  }
  await removeMedia([update.draftPath]);
  return profileView();
}
export async function approveMask(version: number, maskVersion: number, input: Buffer, mode: MaskMode = "clothing") {
  const marked = await parseMask(input);
  if (mode === "face") validateFaceMark(marked);
  const png = await maskPng(marked);
  const filename = await saveMedia(png);
  const row = db().transaction(() => {
    const current = profile();
    if (!current.normalizedPhotoPath || current.photoVersion !== version || current.maskVersion !== maskVersion) return null;
    db().prepare(`UPDATE UserProfile SET maskPath=?,draftPath=NULL,maskNote=NULL,maskMode=?,draftMode=?,
      maskVersion=maskVersion+1,updatedAt=CURRENT_TIMESTAMP WHERE id=?`).run(filename, mode, mode, currentProfileId());
    return { current, baseFiles: invalidateBases() };
  }).immediate();
  if (!row) {
    await removeMedia([filename]);
    throw new InputError("Your profile changed. Reload the editor and try again.", 409);
  }
  await removeMedia([row.current.maskPath, row.current.draftPath, ...row.baseFiles]);
  return profileView();
}
