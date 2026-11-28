import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

test("fitting workflow preserves protected pixels, caches results and invalidates replaced photos", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "fitora-test-"));
  process.env.FITORA_DATA_DIR = temporary;
  delete process.env.FITORA_SEGMENTATION_MODEL;
  delete process.env.OPENAI_API_KEY;
  const { db, catalogue, profile } = await import("../src/lib/db");
  const { InputError } = await import("../src/lib/http");
  const { updatePhoto, approveMask } = await import("../src/lib/profile-service");
  const { HEIGHT, WIDTH, maskPng, parseMask } = await import("../src/lib/images");
  const { generate, result } = await import("../src/lib/tryon");
  const { readMedia } = await import("../src/lib/media");
  try {
    const items = catalogue().filter(item => item.tryOn);
    assert.ok(items.length >= 2, "Import the supplied product photos before testing.");
    await assert.rejects(updatePhoto(Buffer.from("not an image")), /single JPG/);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="768"><rect width="512" height="768" fill="#eee"/><circle cx="256" cy="148" r="46" fill="#bb866b"/><rect x="178" y="213" width="156" height="208" fill="#386a7a"/><path d="M188 421h136v240h-55V493h-27v168h-54z" fill="#393a3c"/></svg>');
    const photo = await sharp(svg).png().toBuffer();
    const uploaded = await updatePhoto(photo);
    assert.ok(uploaded.photoUrl);
    assert.equal(uploaded.ready, false);

    const alpha = Buffer.alloc(WIDTH * HEIGHT, 255);
    for (let row = 430; row < 836; row++) alpha.fill(0, row * WIDTH + 360, row * WIDTH + 660);
    const mask = await maskPng(alpha);
    assert.deepEqual(await parseMask(mask), alpha);
    await assert.rejects(approveMask(uploaded.photoVersion, uploaded.maskVersion, photo), /match your photo/);
    const approved = await approveMask(uploaded.photoVersion, uploaded.maskVersion, mask);
    assert.ok(approved.maskUrl);
    await assert.rejects(generate(items[0].id, false, () => {}), issue => issue instanceof InputError && issue.status === 503);

    let calls = 0;
    const fake = async ({ person }: { person: Buffer }) => {
      calls++;
      const original = await sharp(person).raw().toBuffer();
      for (let i = 0; i < alpha.length; i++) {
        if (!alpha[i]) original[i * 3] = calls === 1 ? 220 : 120;
      }
      return { image: await sharp(original, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).png().toBuffer(), usage: undefined };
    };

    const stages: string[] = [];
    const first = await generate(items[0].id, false, stage => stages.push(stage), fake, true);
    const second = await generate(items[1].id, false, () => {}, fake);
    assert.deepEqual(stages, ["Preparing", "Generating", "Processing"]);
    const again = await generate(items[0].id, false, () => {}, fake, true);
    assert.equal(again.id, first.id);
    assert.equal(again.cached, true);
    assert.equal(calls, 2);

    const original = await sharp(await readMedia(profile().normalizedPhotoPath!)).raw().toBuffer();
    for (const id of [first.id, second.id]) {
      const preview = await sharp(await readMedia(result(id).finalImagePath!)).raw().toBuffer();
      let changed = 0;
      for (let i = 0; i < alpha.length; i++) {
        const start = i * 3;
        for (let channel = 0; channel < 3; channel++) {
          if (preview[start + channel] === original[start + channel]) continue;
          assert.equal(alpha[i], 0, "A protected pixel was changed");
          changed++;
        }
      }
      assert.ok(changed > 0);
    }
    const oldFile = result(first.id).finalImagePath!;
    const { prepareBase } = await import("../src/lib/fitting-base");
    const { currentBase } = await import("../src/lib/db");
    await prepareBase(approved.photoVersion, approved.maskVersion, fake);
    const legacyBase = currentBase();
    assert.ok(legacyBase);
    await prepareBase(approved.photoVersion, approved.maskVersion, fake);
    assert.deepEqual(currentBase(), legacyBase);
    assert.equal(calls, 3, "The fitting base should be reused");
    assert.equal((await generate(items[0].id, false, () => {}, fake, true)).id, first.id);
    const baseFile = currentBase()!.imagePath;
    const basePhoto = await readMedia(baseFile);
    const usingBase = await generate(items[0].id, false, () => {}, async input => {
      assert.deepEqual(input.person, basePhoto);
      return fake(input);
    });
    assert.notEqual(usingBase.id, first.id);
    assert.equal(calls, 4, "The earlier original-photo preview must not be reused for a new base");
    await approveMask(approved.photoVersion, approved.maskVersion, mask);
    const newMask = await generate(items[0].id, false, () => {}, fake, true);
    assert.notEqual(newMask.id, first.id);
    assert.equal(newMask.cached, false);
    assert.equal(currentBase(), undefined);
    await assert.rejects(readMedia(baseFile), { code: "ENOENT" });
    await assert.rejects(generate(items[0].id, true, () => {}, async () => {
      throw new InputError("OpenAI credits or quota are unavailable.", 402);
    }), issue => issue instanceof InputError && issue.status === 402);
    await assert.rejects(generate(items[0].id, true, () => {}, async () => ({
      image: photo, usage: undefined,
    })), /changed framing/);

    assert.equal((await updatePhoto(await sharp(photo).flip().png().toBuffer())).ready, false);
    assert.throws(() => result(first.id), /not found/);
    await assert.rejects(readMedia(oldFile), { code: "ENOENT" });
    const { preparePrivateBase, readPrivateBase } = await import("../src/lib/private-base");
    const { generatePrivateTryOn } = await import("../src/lib/tryon");
    const version = profile().photoVersion;
    const fitted = await maskPng(Buffer.alloc(WIDTH * HEIGHT, 255));
    let prepared = 0;
    const previewBase = async () => { prepared++; return { image: fitted, usage: undefined }; };
    const ready = await preparePrivateBase(version, previewBase);
    assert.equal(ready.ready, true);
    assert.equal(ready.maskUrl, null);
    assert.equal("baseUrl" in ready, false);
    assert.equal("image" in ready, false);
    await preparePrivateBase(version, previewBase);
    assert.equal(prepared, 1);
    assert.deepEqual(readPrivateBase(version)?.image, fitted);
    let previews = 0;
    const edit = async (reference: Buffer, garment: Buffer, person: Buffer) => {
      previews++;
      assert.deepEqual(reference, fitted);
      assert.ok(garment.length > 0);
      assert.notDeepEqual(reference, person);
      return { image: Buffer.from(person), usage: undefined };
    };
    const inspect = async () => ({ upper: Buffer.alloc(WIDTH * HEIGHT), trousers: Buffer.alloc(WIDTH * HEIGHT) });
    const verify = async () => {};
    const dressed = await generatePrivateTryOn(items[0].id, false, () => {}, edit, inspect, verify);
    assert.equal((await generatePrivateTryOn(items[0].id, false, () => {}, edit, inspect, verify)).id, dressed.id);
    assert.equal(previews, 1);
    assert.notDeepEqual(await readMedia(result(dressed.id).finalImagePath!), fitted);

    await updatePhoto();
    assert.equal(readPrivateBase(version), undefined);
    assert.equal(profile().normalizedPhotoPath, null);
  } finally {
    db().close();
    await rm(temporary, { recursive: true, force: true });
  }
});

test("the OpenAI SDK sends a single masked edit and maps billing and service errors", async context => {
  const { editImage } = await import("../src/lib/ai");
  const { InputError } = await import("../src/lib/http");
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "fixture-key";
  let status = 429;
  let calls = 0;
  const nativeFetch = globalThis.fetch;
  context.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (new URL(request.url).protocol === "data:") return nativeFetch(request);
    calls++;
    assert.equal(new URL(request.url).pathname, "/v1/images/edits");
    const body = await request.formData();
    assert.equal(body.get("model"), "gpt-image-2.6-sunburst");
    assert.equal(body.get("n"), "1");
    assert.equal(body.get("quality"), "medium");
    assert.deepEqual(body.getAll("image[]").map(value => (value as File).name), ["person.png", "garment.webp"]);
    assert.equal((body.get("mask") as File).name, "mask.png");
    return Response.json({ error: { message: "Fixture response", code: status === 429 ? "insufficient_quota" : "server_error" } }, { status });
  });
  const bytes = Buffer.from("fixture bytes");
  const input = { person: bytes, garment: bytes, mask: bytes, selectedModel: "gpt-image-2.6-sunburst" };
  try {
    await assert.rejects(editImage(input), issue => issue instanceof InputError && issue.status === 402);
    status = 500;
    await assert.rejects(editImage(input), issue => issue instanceof InputError && issue.status === 502);
    assert.equal(calls, 2);
  } finally {
    context.mock.restoreAll();
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});

test("alignment accepts brightness changes and rejects shifted protected details", async () => {
  const { composite, WIDTH, HEIGHT } = await import("../src/lib/images");
  const photo = Buffer.alloc(WIDTH * HEIGHT * 3);
  const brighter = Buffer.alloc(photo.length);
  const shifted = Buffer.alloc(photo.length);
  const alpha = Buffer.alloc(WIDTH * HEIGHT, 255);
  function value(x: number, y: number) {
    return (Math.floor(x / 31) + Math.floor(y / 29)) % 2 ? 130 : 45;
  }
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = y * WIDTH + x;
      const editable = x > 350 && x < 650 && y > 400 && y < 850;
      if (editable) alpha[i] = 0;
      photo.fill(value(x, y), i * 3, i * 3 + 3);
      brighter.fill(editable ? 220 : value(x, y) + 60, i * 3, i * 3 + 3);
      shifted.fill(value(x + 15, y + 14), i * 3, i * 3 + 3);
    }
  }
  const png = (input: Buffer) => sharp(input, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).png().toBuffer();
  const original = await png(photo);
  const accepted = await sharp(await composite(original, await png(brighter), alpha)).raw().toBuffer();
  const protectedUntouched = alpha.every((protectedPixel, i) => !protectedPixel ||
    accepted.subarray(i * 3, i * 3 + 3).equals(photo.subarray(i * 3, i * 3 + 3)));
  assert.ok(protectedUntouched);
  assert.equal(accepted[(500 * WIDTH + 500) * 3], 220);
  const shiftedPng = await png(shifted);
  await assert.rejects(composite(original, shiftedPng, alpha), /did not align/);
  const faceMode = await sharp(await composite(original, shiftedPng, alpha, "verified-face-and-torso")).raw().toBuffer();
  assert.ok(alpha.every((isProtected, i) => !isProtected ||
    faceMode.subarray(i * 3, i * 3 + 3).equals(photo.subarray(i * 3, i * 3 + 3))));
});

test("face mode removes old sleeves from the composite boundary and rejects a wider torso", async () => {
  const { faceCompositeMask, faceRegistration } = await import("../src/lib/segmentation");
  const { faceEditAlpha, validateFaceMark, registerGenerated, WIDTH, HEIGHT } = await import("../src/lib/images");
  const plane = () => Buffer.alloc(WIDTH * HEIGHT);
  function draw(pixels: Buffer, x: number, y: number, width: number, height: number, value = 1) {
    for (let row = y; row < y + height; row++) pixels.fill(value, row * WIDTH + x, row * WIDTH + x + width);
  }
  const head = plane();
  draw(head, 465, 190, 95, 105);
  const oldUpper = plane();
  draw(oldUpper, 405, 320, 215, 420);
  draw(oldUpper, 355, 370, 50, 350);
  draw(oldUpper, 620, 370, 50, 350);
  const newUpper = plane();
  draw(newUpper, 405, 320, 215, 378);
  draw(newUpper, 355, 370, 50, 145);
  draw(newUpper, 620, 370, 50, 145);
  const arms = plane();
  draw(arms, 355, 515, 50, 205);
  draw(arms, 620, 515, 50, 205);
  const original = { upper: oldUpper, arms: plane(), head };
  const edited = { upper: newUpper, arms, head };
  const mark = Buffer.alloc(WIDTH * HEIGHT, 255);
  draw(mark, 475, 215, 75, 70, 0);
  validateFaceMark(mark);
  assert.throws(() => validateFaceMark(Buffer.alloc(mark.length)), /just your face/);
  assert.equal(faceEditAlpha(mark)[240 * WIDTH + 500], 255);
  assert.equal(faceEditAlpha(mark)[600 * WIDTH + 500], 0);
  const mask = faceCompositeMask(original, { ...edited, arms: plane() }, mark);
  assert.equal(mask[615 * WIDTH + 377], 0, "Old sleeve is inside the final edit");
  assert.equal(mask[721 * WIDTH + 500], 0, "Old hem remains editable");
  assert.equal(mask[240 * WIDTH + 500], 255, "Original face is preserved");
  assert.equal(mask[890 * WIDTH + 500], 255, "Original trousers are preserved");
  assert.equal(mask[500 * WIDTH + 200], 255, "Distant background is preserved");

  const movedHead = plane();
  draw(movedHead, 525, 190, 95, 105);
  assert.throws(() => faceCompositeMask(original, { ...edited, head: movedHead }, mark), /line up the generated photo/);

  const transform = faceRegistration(original, { ...edited, head: movedHead });
  assert.deepEqual(transform, { scale: 1, left: -60, top: 0 });
  const makePng = (source: Buffer) => sharp(source.map(value => value * 255),
    { raw: { width: WIDTH, height: HEIGHT, channels: 1 } }).png().toBuffer();
  const registered = await registerGenerated(await makePng(head), await makePng(movedHead), transform!);
  const pixels = await sharp(registered).greyscale().raw().toBuffer();
  assert.deepEqual(pixels, head.map(value => value * 255));
  assert.equal(faceRegistration(original, edited), null);

  const wider = plane();
  draw(wider, 307, 320, 410, 420);
  assert.throws(() => faceCompositeMask(original, { ...edited, upper: wider }, mark), /width of your torso/);
});

test("private fitting sends no mask and uses the private reference only for the finished outfit", async context => {
  const { editPrivateBase, editPrivateTryOn } = await import("../src/lib/ai");
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "fixture-key";
  const nativeFetch = globalThis.fetch;
  let calls = 0;
  context.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    if (new URL(outgoing.url).protocol === "data:") return nativeFetch(outgoing);
    assert.equal(new URL(outgoing.url).pathname, "/v1/images/edits");
    const payload = await outgoing.formData();
    assert.equal(payload.has("mask"), false);
    const paths = [payload.get("image"), ...payload.getAll("image[]")].filter(Boolean).map(value => (value as File).name);
    const count = calls++;
    assert.deepEqual(paths, [
      ["person.png"], ["person.png", "garment.webp", "original.png"], ["person.png", "garment.webp"], ["person.png"],
    ][count]);
    if (count === 3) return Response.json({ error: { code: "moderation_blocked" } }, { status: 400 });
    return Response.json({ data: [{ b64_json: Buffer.from("fixture").toString("base64") }] });
  });
  try {
    const sample = Buffer.from("fixture");
    await editPrivateBase(sample);
    await editPrivateTryOn(sample, sample, sample, "gpt-image-2.6-sunburst");
    await editPrivateTryOn(sample, sample, sample, "gpt-image-2.6-sunburst", true);
    await assert.rejects(editPrivateBase(sample), /Use original photo/);
    assert.equal(calls, 4);
  } finally {
    context.mock.restoreAll();
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});

