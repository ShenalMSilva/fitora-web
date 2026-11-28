import OpenAI, { toFile } from "openai";
import { InputError } from "./http";
import { model } from "./ai-model";
import type { Measurements } from "./size-algorithm";

export function fitMeasurementGuidance(measurements?: Measurements) {
  if (!measurements) return "";
  const values = [["height", measurements.heightCm], ["chest/bust circumference", measurements.chestCm], ["waist circumference", measurements.waistCm]]
    .flatMap(([label, value]) => value === null ? [] : [`${label}: ${value} cm`]);
  return values.length ? ` Shopper's body measurements: ${values.join(", ")}. Use these as fit guidance for garment drape and ease. Keep the actual build and proportions in the shopper's photo, including a slim frame when present. Do not widen or reshape the person or copy the product model's build.` : "";
}

export { model };
export const settings = { n: 1, quality: "medium", size: "1024x1536", output_format: "png" } as const;
export const prompt = "Precisely replace the upper-body garment in the first photograph with the exact garment in the second reference. Use the second image only for clothing design, including color, fabric, neckline, seams, graphics and logos. Keep the first photo's exact framing, pose, body silhouette, face, hair, skin, hands, lower garments, lighting and background. Edit only the transparent region of the supplied mask. Fit the new neckline, cuffs and hem naturally to the original pose. Remove all traces of the previous top inside the edit region. Return one photograph at the same framing.";

export const faceModePrompt = "Replace the entire original upper garment with the exact new product from image 2. Remove every trace of the previous garment, including fabric around the collar, sleeve ends, side seams and hem. Reconstruct naturally any arm or background revealed by shorter sleeves. Use image 1 as the exact geometry reference. Keep the person's original build, shoulder and waist widths, arm thickness, posture, hand position, body proportions, camera framing, trousers, background and lighting. Do not inherit the reference model's body, face or pose.";

export const bottomsPrompt = "Replace only the trousers or shorts inside the transparent mask with the exact lower garment shown in image 2. Preserve its color, cut and details. Keep the original shirt, face, hands, shoes, body shape, pose and background.";

export async function editImage({ person, garment, mask, selectedModel, protectFace = false, bottoms = false, measurements }: {
  person: Buffer; garment: Buffer; mask: Buffer; selectedModel: string; protectFace?: boolean; bottoms?: boolean; measurements?: Measurements;
}) {
  return runEdit(person, mask, selectedModel, (protectFace ? faceModePrompt : bottoms ? bottomsPrompt : prompt) + fitMeasurementGuidance(measurements), garment);
}

export const basePrompt = "Edit only the upper-body region in the mask. Remove the existing outer shirt, including every fragment of the original collar, cuffs, sleeves and hem. Replace it with a plain, opaque, fitted neutral crew-neck undershirt with short sleeves and no graphics, for a fitting reference. Keep the exact pose, person, framing, face, hair, hands, pants and background. Where the old shirt extended beyond the new top, restore the visible surroundings naturally. No new accessories.";

export async function editBase({ person, mask, selectedModel, measurements }: {
  person: Buffer; mask: Buffer; selectedModel: string; measurements?: Measurements;
}) {
  return runEdit(person, mask, selectedModel, basePrompt + fitMeasurementGuidance(measurements));
}

export const privateBasePrompt = "Create a nonsexual, private clothing fitting reference of the same consenting adult. Replace the outer clothing with plain opaque fitted underwear shorts with full coverage, styled as a basic apparel catalog fitting reference. For a male subject leave the torso bare; where appropriate keep a plain opaque fitted top for chest coverage. No nudity or sexual posing. Preserve the original face, hair, hands, build, shoulder and waist widths, proportions, skin tone, posture, camera framing, and background exactly. Keep the same arm and leg positions. Do not make the person more muscular or slimmer. Use the existing photo alone as reference.";

export const privateTryOnPrompt = "Create a fully dressed fitting preview. Image 1 is the fitting reference for this same person's exact body proportions, face and pose. Image 2 is the exact upper garment to wear. Image 3 is the person's original clothed photo for exact face, pose, background, framing and trousers. Put on the whole upper garment from image 2, preserving its color, material, cut and details, and restore the original trousers from image 3. The final person must be fully dressed in the chosen top and real trousers, with no visible underwear. Make the sleeves, neckline and hem natural and remove all traces of the old top. Keep the person's face, actual build, limb positions and background from image 3, not from the product model.";

const privateDressPrompt = "Create a fully dressed fitting preview. Image 1 is the fitting reference for this same person's exact body proportions, face and pose. Image 2 is the exact one-piece dress to wear. Image 3 is the person's original clothed photo for exact face, pose, background and framing. Replace the existing outfit with the dress from image 2, preserving its real color, fabric, neckline, sleeves, waist, skirt shape, length and details. Keep the same person, body shape, face, hair, arms, hands, legs, pose and background from image 3, not from the product model. The person must remain fully clothed with natural garment coverage; do not add accessories or alter body proportions.";
const directDressPrompt = "In image 1, replace the person's current outfit with the exact one-piece dress shown in image 2. Preserve the dress's real color, fabric, neckline, sleeves, waist, skirt shape, length and details. Keep the same person, face, hair, body proportions, arms, hands, legs, pose, background and camera framing. The person must remain fully clothed with natural garment coverage; do not add accessories or alter body proportions.";

export function editPrivateBase(person: Buffer, measurements?: Measurements) {
  return runEdit(person, undefined, model(), privateBasePrompt + fitMeasurementGuidance(measurements));
}

const directTryOnPrompt = "Create a fully dressed clothing fitting preview. In image 1, replace only the current top with the exact top shown in image 2. Preserve its real color, pattern, cut and details. Remove every trace of the old top including cuffs, collar and hem. Keep the person from image 1, their face, hairstyle, body proportions, pose, trousers, background and camera framing. Keep the subject fully clothed in the selected top and original trousers.";

export function editPrivateTryOn(person: Buffer, garment: Buffer, original: Buffer, selectedModel: string,
  useOriginal = false, garmentType: "top" | "bottom" | "dress" = "top", measurements?: Measurements, sizing = "") {
  const fit = fitMeasurementGuidance(measurements) + sizing;
  if (garmentType === "bottom") return runEdit(original, undefined, selectedModel,
    "Replace only the lower garment in image 1 with the exact lower garment shown in image 2, whether it is a skirt, trousers, jeans or shorts. Preserve its real color, cut, length, seams, waistband and fabric. Keep the person fully clothed. Preserve the original top, pose, body shape, face, hands, shoes and background. Remove visible remnants of the replaced garment and match the original framing." + (useOriginal ? "" : " Image 3 is a private reference for the same person. Use it only for body proportions. Keep the original top from image 1.") + fit,
    garment, useOriginal ? undefined : person);
  if (garmentType === "dress") return runEdit(person, undefined, selectedModel,
    (useOriginal ? directDressPrompt : privateDressPrompt) + fit, garment, useOriginal ? undefined : original);
  return runEdit(person, undefined, selectedModel, (useOriginal ? directTryOnPrompt : privateTryOnPrompt) + fit,
    garment, useOriginal ? undefined : original);
}

async function runEdit(person: Buffer, mask: Buffer | undefined, selectedModel: string, editPrompt: string,
  garment?: Buffer, original?: Buffer) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new InputError("Virtual try-on is temporarily unavailable. Please try again later.", 503);
  const client = new OpenAI({ apiKey: key, maxRetries: 0, timeout: 240_000 });
  try {
    const [photoFile, garmentFile, maskFile, originalFile] = await Promise.all([
      toFile(person, "person.png", { type: "image/png" }),
      garment && toFile(garment, "garment.webp", { type: "image/webp" }),
      mask && toFile(mask, "mask.png", { type: "image/png" }),
      original && toFile(original, "original.png", { type: "image/png" }),
    ]);
    const imageFiles = [photoFile, ...(garmentFile ? [garmentFile] : []), ...(originalFile ? [originalFile] : [])];
    const result = await client.images.edit({
      model: selectedModel, image: imageFiles.length === 1 ? photoFile : imageFiles,
      ...(maskFile ? { mask: maskFile } : {}), prompt: editPrompt, ...settings,
    });
    const b64 = result.data?.[0]?.b64_json;
    if (!b64 || b64.length > 40_000_000) throw new InputError("The image service did not return a usable preview.", 502);
    return { image: Buffer.from(b64, "base64"), usage: result.usage };
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      if (error.code === "insufficient_quota" || error.code === "billing_hard_limit_reached" || error.status === 402) {
        throw new InputError("Virtual try-on is temporarily unavailable. Please try again later.", 402);
      }
      if (error.status === 429) throw new InputError("Too many try-on requests right now. Please wait a moment and try again.", 429);
      if (error.status === 401 || error.code === "invalid_api_key") {
        throw new InputError("Virtual try-on is temporarily unavailable. Please try again later.", 503);
      }
      if (error.status === 403) {
        throw new InputError("Virtual try-on is not available right now. Please contact FITORA support for help.", 503);
      }
      if (error.code === "moderation_blocked" || error.code === "content_policy_violation") {
        throw new InputError(editPrompt === privateBasePrompt
          ? "We couldn't prepare a fitting reference from this photo. Choose Use original photo to continue."
          : "We couldn't create a preview from this photo and item. Try a different photo or product.", 422);
      }
      if (error.code === "model_not_found" || error.status === 404) {
        throw new InputError("Virtual try-on is temporarily unavailable. Please try again later.", 503);
      }
      if (error.status === 400 || error.status === 422) {
        throw new InputError(editPrompt === privateBasePrompt
          ? "We couldn't prepare a fitting reference. Choose Use original photo to continue."
          : "We couldn't create a preview from these images. Try a different photo or product.", 422);
      }
      throw new InputError("The fitting service is temporarily unavailable or took too long. Please try again.", 502);
    }
    throw error;
  }
}
