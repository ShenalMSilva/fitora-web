import { createHash } from "node:crypto";
import sharp from "sharp";
import { endpoint, file, form, InputError } from "@/lib/http";
import { currentUser, isFittingOwner, productsForShop, withUserFittingProfile } from "@/lib/store";
import { currentProfileId, db } from "@/lib/db";

import { searchScore } from "@/lib/searching-algorithm";
import { cataloguePhotoSheets } from "@/lib/catalogue-photo-match";

const usage = new Map<string, { count: number; expires: number }>();
const limit = 4 * 1024 * 1024;
export const POST = endpoint(async request => {
  const data = await form(request, limit);
  const question = String(data.get("question") ?? "").trim().slice(0, 500);
  const attachment = data.get("image");
  const picture = attachment instanceof File && attachment.size > 0;
  if (!question && !picture) throw new InputError("Enter a message or attach a photo.");

  const catalogue = productsForShop();
  const compact = (product: typeof catalogue[number]) => ({
    id: product.id, name: product.name, imagePath: product.imagePath,
    sizes: [...new Set(product.variants.filter(v => v.available > 0).map(v => v.size))],
  });
  const ranked = catalogue.map(product => ({ product, score: searchScore(product.name, question, "") }))
    .filter(row => row.score > 0).sort((a, b) => b.score - a.score);
  const focusedId = data.get("focused");
  const focused = catalogue.find(product => product.id === focusedId);
  const local = ranked[0]?.product ?? focused;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new InputError("Shopping chat is currently unavailable.", 503);
  const user = await currentUser();
  if (picture && !user) throw new InputError("Sign in to search with a photo.", 401);
  const quotaKey = user ? "user:" + user.id : "guest";
  const photoBytes = picture ? await file(data, "image", limit) : null;
  const digest = photoBytes && createHash("sha256").update(photoBytes).digest("hex");
  const known = digest && user && await isFittingOwner(user)
    ? withUserFittingProfile(user, () => db().prepare(
      "SELECT productId FROM TryOnResult WHERE profileId=? AND downloadDigest=? ORDER BY createdAt DESC LIMIT 1"
    ).get(currentProfileId(), digest) as { productId: string } | undefined)
    : undefined;
  const knownProduct = catalogue.find(item => item.id === known?.productId);

  const now = Date.now();
  for (const [id, entry] of usage) if (entry.expires <= now) usage.delete(id);
  const quota = usage.get(quotaKey) ?? { count: 0, expires: now + 3600000 };
  if (quota.count >= 15) throw new InputError("You’ve reached the chat limit for this hour.", 429);
  const content: object[] = [{ type: "text", text: question || "Find clothing similar to this photo." }];
  if (photoBytes) {
    try {
      const source = sharp(photoBytes, { limitInputPixels: 16000000 });
      if (!["jpeg", "png", "webp"].includes((await source.metadata()).format ?? "")) throw new Error();
      const jpeg = await source.rotate().resize(768, 768, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
      content.push({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + jpeg.toString("base64"), detail: "high" } });
    } catch { throw new InputError("Upload a valid JPG, PNG or WebP reference photo."); }
  }
  quota.count++;
  usage.set(quotaKey, quota);
  const ordered = [...new Set([knownProduct, local, focused, ...catalogue].filter(item => item !== undefined))];
  const candidates = picture ? ordered : ordered.slice(0, 100);
  const comparison = picture ? await cataloguePhotoSheets(candidates) : null;
  if (comparison) {
    content.push({ type: "text", text: "The first image is the shopper’s reference. Compare the garment itself with the numbered catalogue photos. The shopper may be wearing a FITORA garment, including in a virtual try-on photo. Ignore the person's face, body, pose, background and lighting. Compare the garment's cut, collar, sleeves, pattern, seams, buttons and distinctive details. Use the photo matching rules in the system message. Return at most one product ID. " + (knownProduct ? "FITORA verified this preview belongs to product ID " + knownProduct.id + "." : "") });
    for (const sheet of comparison.sheets) {
      content.push({ type: "text", text: "Catalogue photo number to product ID: " + sheet.labels });
      content.push({ type: "image_url", image_url: { url: sheet.url, detail: "low" } });
    }
  }
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", signal: AbortSignal.timeout(25000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.FITORA_CHAT_MODEL || "gpt-4o-mini",
      max_completion_tokens: 220,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "shopping_reply",
          strict: true,
          schema: {
            type: "object",
            properties: {
              reply: { type: "string" },
              ids: { type: "array", items: { type: "string" } },
              match: { type: "string", enum: ["exact", "similar", "none"] },
              color: { type: "string", enum: ["agrees", "differs", "unknown"] },
              sleeves: { type: "string", enum: ["agrees", "differs", "unknown"] },
              construction: { type: "string", enum: ["agrees", "differs", "unknown"] },
              distinctiveDetailAgrees: { type: "boolean" },
            },
            required: ["reply", "ids", "match", "color", "sleeves", "construction", "distinctiveDetailAgrees"],
            additionalProperties: false,
          },
        },
      },
      messages: [
        { role: "system", content: "You are FITORA’s friendly clothing assistant. Reply naturally in the shopper’s language. Return JSON {reply:string,ids:string[],match:string}. For text-only requests, use the conversation to resolve follow-ups and suggest up to four matching products using only provided IDs and live sizes. For a photo request, prefer an exact match. " +
          "Compare dominant color, sleeve length, and construction (garment type, collar and front closure). Mark each agrees, differs, or unknown. Use unknown when hidden or unclear. A visible black or dark navy garment differs from white or cream. Long sleeves rolled up are long sleeves. A clearly different logo or pattern is a construction difference. Mark distinctiveDetailAgrees only for a visible matching feature such as a recognizable logo in the same position or a distinctive pattern. " +
          "Reject visible differences. Return one strong candidate when all three attributes agree, or when two agree and a distinctive detail also agrees. Use match=similar if exact identity is uncertain. A different person, pose or background does not disqualify a match. Include the candidate ID. If FITORA verified a preview product ID, use that ID as exact. " +
          "If no suitable item is visible, set match=none with no IDs. Never invent stock. If the shopper is greeting you, reply briefly without product IDs. If they refer to a missing photo or unspecified garment, ask for clarification. When a photo match is similar, clearly say so. Catalogue: " +
          JSON.stringify(candidates.filter(p => !comparison || comparison.ids.has(p.id) || p === knownProduct).map(p => ({ ...compact(p), imagePath: undefined, description: p.description.slice(0, 150), category: p.category, inStock: p.variants.filter(v => v.available > 0).map(v => ({ size: v.size, color: v.color })) }))) },
        { role: "user", content: "Previous product: " + (focused?.name ?? "none") + ". Recent conversation: " + String(data.get("history") ?? "").slice(0, 1200) },
        { role: "user", content },
      ],
    }),
  });
  if (!response.ok) throw new InputError("Shopping chat is temporarily unavailable.", 503);
  const result = await response.json();
  const answer = JSON.parse(result.choices?.[0]?.message?.content || "{}");
  const ids: unknown[] = Array.isArray(answer.ids) ? answer.ids.slice(0, 4) : [];
  const products = [...new Set(ids)].flatMap(id => {
    const product = candidates.find(candidate => candidate.id === id);
    return product && (!comparison || comparison.ids.has(product.id) || product === knownProduct) ? [compact(product)] : [];
  });
  const reply = typeof answer.reply === "string" && answer.reply.trim();
  if (!reply) throw new InputError("Shopping chat couldn’t prepare a reply. Try again.", 503);
  if (!picture) return Response.json({ reply, products });
  const attributes = [answer.color, answer.sleeves, answer.construction];
  const agreements = attributes.filter(attribute => attribute === "agrees").length;
  const attributesAgree = !attributes.includes("differs")
    && (agreements === 3 || (agreements === 2 && answer.distinctiveDetailAgrees === true));
  const verifiedPreview = answer.match === "exact" && !!knownProduct && products[0]?.id === knownProduct.id;
  if (ids.length === 1 && products.length === 1 && (attributesAgree || verifiedPreview)
    && (answer.match === "exact" || answer.match === "similar")) {
    return Response.json({ reply, products });
  }
  return Response.json({
    reply: /[\u0d80-\u0dff]/u.test(question)
      ? "මේ photo එකට ගැළපෙන product එකක් catalogue එකෙන් තහවුරු කරන්න බැරි වුණා."
      : "I couldn’t confirm a match in our catalogue from this photo.",
    products: [],
  });
});
